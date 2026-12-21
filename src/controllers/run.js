// Live GPS run tracking for the Daily Accountability Tracker.
// Extracted from app.js so no single JS file is too large to check in /
// paste as a Claude artifact. Behaviour is unchanged: app.js injects the
// shared state accessors and helpers via ctx, this module owns the live
// GPS session and the run detail selection.
export function createRunTracker(ctx) {
  const { esc, round, $, addDays, todayKey, shortDate, prettyDate, getDay,
          statCards, analyseButton, emptyState, persist, renderAll,
          renderDashboard } = ctx;
  let liveRun = null;               // in-progress GPS run state, or null
  let runViewId = null;             // run shown in Analyse > Run detail

  // ---------------------------------------------------------- live run tracking
  // Free, no-subscription run tracking with the phone's own GPS
  // (navigator.geolocation.watchPosition). Honest limits: heart rate is NOT
  // live in a web app (Muse copies attach Apple Health HR after the run);
  // background GPS is fragile if the screen locks or the app is switched away,
  // so the run screen asks for a wake lock and says keep the screen on.
  // Route coordinates stay in the user's own sandbox/browser only and are
  // NEVER put in the buddy summary, CSV or analysis prompts.
  const RUN_MAX_ROUTE_POINTS = 500;
  function haversineM(a, b) {
    const R = 6371000, rad = (d) => d * Math.PI / 180;
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const s = Math.sin(dLat / 2) ** 2
      + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }
  const fmtDuration = (sec) => {
    sec = Math.max(0, Math.round(sec || 0));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const p = (n) => String(n).padStart(2, "0");
    return h ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`;
  };
  const paceSecPerKm = (distanceM, durationSec) =>
    distanceM >= 50 && durationSec > 0 ? durationSec / (distanceM / 1000) : null;
  const fmtPace = (secPerKm) => secPerKm == null || !Number.isFinite(secPerKm)
    ? "–:--" : `${Math.floor(secPerKm / 60)}:${String(Math.round(secPerKm % 60)).padStart(2, "0")}`;
  // GPS signal strength from reported accuracy (metres): 0 poor .. 5 excellent.
  function gpsStrength(accuracyM) {
    if (accuracyM == null || !Number.isFinite(accuracyM)) return { bars: 0, label: "no GPS yet" };
    if (accuracyM <= 5) return { bars: 5, label: "excellent" };
    if (accuracyM <= 10) return { bars: 4, label: "strong" };
    if (accuracyM <= 20) return { bars: 3, label: "good" };
    if (accuracyM <= 35) return { bars: 2, label: "fair" };
    if (accuracyM <= 50) return { bars: 1, label: "weak" };
    return { bars: 0, label: "poor" };
  }
  const gpsBarsHtml = (accuracyM) => {
    const { bars, label } = gpsStrength(accuracyM);
    return `<span class="gps-bars" aria-label="GPS ${label}">${[1, 2, 3, 4, 5].map((i) =>
      `<span class="gps-bar${i <= bars ? " on" : ""}" style="height:${4 + i * 3}px"></span>`).join("")}</span>
      <span>GPS ${label}${accuracyM != null ? ` · ±${Math.round(accuracyM)} m` : ""}</span>`;
  };
  // Downsample route points evenly to at most `max`, keeping first and last.
  function downsampleRoute(points, max = RUN_MAX_ROUTE_POINTS) {
    if (!Array.isArray(points) || points.length <= max) return [...(points || [])];
    const out = [], step = (points.length - 1) / (max - 1);
    for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)]);
    return out;
  }
  function sanitizeRun(raw) {
    if (!raw || typeof raw !== "object") return null;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(raw.date || "") ? raw.date : null;
    const distanceM = Number.isFinite(+raw.distanceM) ? +raw.distanceM : NaN;
    const durationSec = Number.isFinite(+raw.durationSec) ? +raw.durationSec : NaN;
    if (!date || !(distanceM > 0) || distanceM > 500000 || !(durationSec > 0) || durationSec > 86400) return null;
    const route = downsampleRoute((Array.isArray(raw.route) ? raw.route : [])
      .filter((p) => p && Number.isFinite(+p.lat) && Number.isFinite(+p.lon)
        && Math.abs(+p.lat) <= 90 && Math.abs(+p.lon) <= 180)
      .map((p) => ({ lat: round(+p.lat, 6), lon: round(+p.lon, 6),
                     ...(Number.isFinite(+p.t) ? { t: Math.round(+p.t) } : {}) })), 1000);
    const splits = (Array.isArray(raw.splits) ? raw.splits : [])
      .filter((s) => Number.isFinite(+s) && +s > 0 && +s < 3600).slice(0, 200)
      .map((s) => round(+s, 1));
    const hr = (v) => v != null && Number.isFinite(+v) && +v >= 30 && +v <= 230 ? Math.round(+v) : null;
    return {
      id: String(raw.id || `run-${date}-${Math.round(distanceM)}-${Math.round(durationSec)}`).slice(0, 80),
      date,
      startedAt: typeof raw.startedAt === "string" ? raw.startedAt.slice(0, 40) : `${date}T12:00:00`,
      distanceM: round(distanceM, 1), durationSec: round(durationSec, 1),
      movingSec: Number.isFinite(+raw.movingSec) && +raw.movingSec > 0
        ? Math.min(round(+raw.movingSec, 1), round(durationSec, 1)) : round(durationSec, 1),
      splits, route,
      source: ["gps", "manual", "health"].includes(raw.source) ? raw.source : "manual",
      hrAvgBpm: hr(raw.hrAvgBpm), hrMaxBpm: hr(raw.hrMaxBpm),
      notes: String(raw.notes ?? "").slice(0, 300),
    };
  }
  function sanitizeRuns(raw) {
    if (!Array.isArray(raw)) return [];
    const byId = new Map();
    for (const item of raw.slice(0, 2000)) {
      const r = sanitizeRun(item);
      if (r) byId.set(r.id, r);
    }
    return [...byId.values()].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  }
  const runsOn = (key) => ctx.getRuns().filter((r) => r.date === key);
  function syncWorkoutRunKm(key) {
    const d = getDay(key), dayRuns = runsOn(key);
    if (dayRuns.length) {
      if (!d.workout.types.includes("running")) d.workout.types.push("running");
      d.workout.runKm = round(dayRuns.reduce((s, r) => s + r.distanceM, 0) / 1000, 2);
    }
  }
  function runsSummaryText() {
    if (!ctx.getRuns().length) return "No runs recorded yet.";
    const lines = ctx.getRuns().slice(-12).map((r) =>
      `${r.date}: ${(r.distanceM / 1000).toFixed(2)} km in ${fmtDuration(r.durationSec)}`
      + ` (avg pace ${fmtPace(paceSecPerKm(r.distanceM, r.movingSec))} /km, ${r.source}`
      + `${r.hrAvgBpm ? `, avg HR ${r.hrAvgBpm} bpm` : ""})`);
    const week = runWeekStats(ctx.getSelectedDate());
    return `Runs (route coordinates never included):\n${lines.join("\n")}`
      + `\nLast 7 days: ${week.count} run(s), ${(week.distanceM / 1000).toFixed(1)} km total`
      + (week.avgPace ? `, avg pace ${fmtPace(week.avgPace)} /km` : "") + ".";
  }
  function runWeekStats(endKey = ctx.getSelectedDate()) {
    const start = addDays(endKey, -6);
    const inWeek = ctx.getRuns().filter((r) => r.date >= start && r.date <= endKey);
    const distanceM = inWeek.reduce((s, r) => s + r.distanceM, 0);
    const movingSec = inWeek.reduce((s, r) => s + r.movingSec, 0);
    return { runs: inWeek, count: inWeek.length, distanceM, movingSec,
             avgPace: paceSecPerKm(distanceM, movingSec),
             longestM: inWeek.reduce((m, r) => Math.max(m, r.distanceM), 0) };
  }
  // Buddy-summary run line. CONSENT RULE: only called when the user ticked
  // "Include runs in WhatsApp/email summary" (default OFF). Distance/pace/time
  // only — route coordinates NEVER leave the device/sandbox.
  function runSummaryLine(key = ctx.getSelectedDate()) {
    const dayRuns = runsOn(key);
    if (!dayRuns.length) return null;
    const distanceM = dayRuns.reduce((s, r) => s + r.distanceM, 0);
    const movingSec = dayRuns.reduce((s, r) => s + r.movingSec, 0);
    return `• Run - ${(distanceM / 1000).toFixed(2)} km in ${fmtDuration(movingSec)}`
      + ` (avg pace ${fmtPace(paceSecPerKm(distanceM, movingSec))} /km) 🏃`;
  }
  // Route polyline on a plain SVG canvas: no map tiles, no API keys, no
  // location data sent anywhere. Scaled to fit, north up.
  function routeSvg(route, label = "Run route") {
    const pts = (route || []).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
    if (pts.length < 2)
      return '<p class="muted">No GPS route for this run (manual entry or GPS was off).</p>';
    const lat0 = pts[0].lat * Math.PI / 180;
    const xy = pts.map((p) => [p.lon * Math.cos(lat0), -p.lat]);
    const xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const spanX = Math.max(maxX - minX, 1e-6), spanY = Math.max(maxY - minY, 1e-6);
    const scale = Math.min(640 / spanX, 300 / spanY);
    const ox = 30 + (640 - spanX * scale) / 2, oy = 25 + (300 - spanY * scale) / 2;
    const proj = xy.map(([x, y]) => [ox + (x - minX) * scale, oy + (y - minY) * scale]);
    const path = proj.map((p, i) => `${i ? "L" : "M"}${round(p[0], 1)},${round(p[1], 1)}`).join(" ");
    const [sx, sy] = proj[0], [ex, ey] = proj.at(-1);
    return `<svg class="chart run-route" viewBox="0 0 700 350" role="img" aria-label="${esc(label)}">
      <rect x="10" y="10" width="680" height="330" rx="14" fill="#f2f7f2"/>
      <path d="${path}" fill="none" stroke="#166534" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${round(sx, 1)}" cy="${round(sy, 1)}" r="8" fill="#22c55e" stroke="#fff" stroke-width="2.5"/>
      <circle cx="${round(ex, 1)}" cy="${round(ey, 1)}" r="8" fill="#dc2626" stroke="#fff" stroke-width="2.5"/>
      <text x="24" y="334" font-size="12" fill="#5f6b64">● start · ● finish · route stays on your device/sandbox only</text></svg>`;
  }

  // ---- live GPS session (in-memory only until Finish saves it)
  function newLiveRun() {
    return { status: "waiting", watchId: null, timerId: null, wakeLock: null,
      startedAtMs: Date.now(), accumulatedMs: 0, resumedAtMs: null,
      distanceM: 0, movingSec: 0, lastPoint: null, lastAcceptedAtMs: null,
      points: [], segments: [], splits: [], nextSplitM: 1000, splitStartSec: 0,
      accuracyM: null, error: "", rejected: 0 };
  }
  const liveElapsedSec = () => !liveRun ? 0
    : (liveRun.accumulatedMs + (liveRun.resumedAtMs ? Date.now() - liveRun.resumedAtMs : 0)) / 1000;
  function liveCurrentPace() {
    if (!liveRun) return null;
    const cutoff = Date.now() - 30000; // smoothed over the last 30 seconds
    const recent = liveRun.segments.filter((s) => s.atMs >= cutoff);
    const dist = recent.reduce((s, x) => s + x.distM, 0);
    const time = recent.reduce((s, x) => s + x.dtSec, 0);
    return dist >= 20 && time > 0 ? paceSecPerKm(dist, time) : null;
  }
  async function requestWakeLock() {
    try {
      if (liveRun && navigator.wakeLock?.request)
        liveRun.wakeLock = await navigator.wakeLock.request("screen");
    } catch { /* wake lock is best-effort; UI says keep screen on */ }
  }
  function releaseWakeLock() {
    try { liveRun?.wakeLock?.release(); } catch { /* ignore */ }
    if (liveRun) liveRun.wakeLock = null;
  }
  function onRunPosition(pos) {
    if (!liveRun || liveRun.status === "paused") return;
    const c = pos.coords || {};
    const point = { lat: c.latitude, lon: c.longitude };
    liveRun.accuracyM = Number.isFinite(c.accuracy) ? c.accuracy : null;
    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lon)) return;
    const nowMs = pos.timestamp || Date.now();
    if (liveRun.status === "waiting") {
      liveRun.status = "running";
      liveRun.resumedAtMs = Date.now();
      liveRun.startedAtMs = Date.now();
    }
    if (!liveRun.lastPoint) {
      liveRun.lastPoint = point; liveRun.lastAcceptedAtMs = nowMs;
      liveRun.points.push({ ...point, t: 0 });
      updateLiveRunDom(); return;
    }
    const distM = haversineM(liveRun.lastPoint, point);
    const dtSec = Math.max(0, (nowMs - liveRun.lastAcceptedAtMs) / 1000);
    // Filtering: ignore very inaccurate fixes for distance, tiny jitter, and
    // impossible jumps (GPS teleport). Rejected fixes still update accuracy UI.
    if ((liveRun.accuracyM != null && liveRun.accuracyM > 50)
        || (dtSec > 0 && distM / dtSec > 12)) { liveRun.rejected++; updateLiveRunDom(); return; }
    if (distM < 2) { updateLiveRunDom(); return; }
    const prevDistanceM = liveRun.distanceM;
    liveRun.distanceM += distM;
    if (dtSec > 0 && distM / dtSec > 0.5) liveRun.movingSec += dtSec;
    liveRun.segments.push({ atMs: Date.now(), distM, dtSec });
    liveRun.segments = liveRun.segments.filter((s) => s.atMs >= Date.now() - 60000);
    liveRun.points.push({ ...point, t: Math.round(liveElapsedSec()) });
    // Per-km splits, interpolated at the boundary crossing.
    while (liveRun.distanceM >= liveRun.nextSplitM) {
      const frac = distM > 0 ? (liveRun.nextSplitM - prevDistanceM) / distM : 1;
      const splitEndSec = liveElapsedSec() - dtSec * (1 - frac);
      liveRun.splits.push(round(splitEndSec - liveRun.splitStartSec, 1));
      liveRun.splitStartSec = splitEndSec;
      liveRun.nextSplitM += 1000;
    }
    liveRun.lastPoint = point; liveRun.lastAcceptedAtMs = nowMs;
    updateLiveRunDom();
  }
  function onRunPositionError(err) {
    if (!liveRun) return;
    liveRun.error = err?.code === 1
      ? "Location permission denied. Allow location for this app/browser in Settings, then tap Start again. You can still add the run manually below."
      : err?.code === 3
        ? "GPS timed out getting a fix. Move outdoors with a clear sky view and try again."
        : "Location is unavailable right now. Check location services are on, move outdoors, and try again.";
    if (liveRun.status === "waiting") stopLiveRunWatch();
    updateLiveRunDom();
    if (ctx.getAnalysisTab() === "run") renderDashboard();
  }
  function stopLiveRunWatch() {
    if (liveRun?.watchId != null) navigator.geolocation?.clearWatch(liveRun.watchId);
    if (liveRun) liveRun.watchId = null;
    if (liveRun?.timerId) clearInterval(liveRun.timerId);
    if (liveRun) liveRun.timerId = null;
    releaseWakeLock();
  }
  function startLiveRun() {
    if (liveRun && ["waiting", "running", "paused"].includes(liveRun.status)) return;
    liveRun = newLiveRun();
    if (!navigator.geolocation?.watchPosition) {
      liveRun.error = "GPS (geolocation) is not supported in this browser/app view. "
        + "Open the tracker in Muse or your phone browser with location enabled, or add the run manually below.";
      liveRun.status = "error"; renderDashboard(); return;
    }
    liveRun.watchId = navigator.geolocation.watchPosition(onRunPosition, onRunPositionError,
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
    liveRun.timerId = setInterval(updateLiveRunDom, 1000);
    requestWakeLock();
    renderDashboard();
  }
  function pauseLiveRun() {
    if (!liveRun || liveRun.status !== "running") return;
    liveRun.accumulatedMs += Date.now() - liveRun.resumedAtMs;
    liveRun.resumedAtMs = null; liveRun.status = "paused";
    liveRun.lastPoint = null; // avoid a jump segment across the pause
    releaseWakeLock(); renderDashboard();
  }
  function resumeLiveRun() {
    if (!liveRun || liveRun.status !== "paused") return;
    liveRun.status = "running"; liveRun.resumedAtMs = Date.now();
    liveRun.lastAcceptedAtMs = Date.now();
    requestWakeLock(); renderDashboard();
  }
  async function finishLiveRun() {
    if (!liveRun) return;
    const durationSec = liveElapsedSec();
    if (liveRun.distanceM < 50 || durationSec < 10) {
      if (!confirm("This run is very short / has almost no GPS distance. Save it anyway?")) return;
    }
    const run = sanitizeRun({
      id: `run-${Date.now()}`, date: todayKey(),
      startedAt: new Date(liveRun.startedAtMs).toISOString(),
      distanceM: liveRun.distanceM, durationSec,
      movingSec: Math.max(1, Math.min(liveRun.movingSec || durationSec, durationSec)),
      splits: liveRun.splits, route: downsampleRoute(liveRun.points),
      source: "gps", notes: "",
    });
    stopLiveRunWatch(); liveRun = null;
    if (run) {
      ctx.setRuns(sanitizeRuns([...ctx.getRuns(), run])); runViewId = run.id;
      syncWorkoutRunKm(run.date);
      await persist();
    }
    renderAll();
  }
  function discardLiveRun() {
    if (liveRun && liveRun.distanceM > 50 && !confirm("Discard this run? It will not be saved.")) return;
    stopLiveRunWatch(); liveRun = null; renderDashboard();
  }
  function updateLiveRunDom() {
    if (!liveRun) return;
    const set = (id, text) => { const el = $(id); if (el) el.textContent = text; };
    set("runLiveDistance", `${(liveRun.distanceM / 1000).toFixed(2)} km`);
    set("runLiveTime", fmtDuration(liveElapsedSec()));
    set("runLivePace", `${fmtPace(liveCurrentPace())} /km`);
    set("runLiveAvgPace", `${fmtPace(paceSecPerKm(liveRun.distanceM, liveRun.movingSec))} /km`);
    const gps = $("runLiveGps"); if (gps) gps.innerHTML = gpsBarsHtml(liveRun.accuracyM);
    const status = $("runLiveStatus");
    if (status) status.textContent = liveRun.error
      || (liveRun.status === "waiting" ? "Waiting for GPS fix… stand outdoors, keep this screen on."
        : liveRun.status === "paused" ? "Paused. Resume when ready — the pause gap won't count as distance."
        : "Recording… keep this screen on; locking the phone may pause GPS in a web app.");
    const route = $("runLiveRoute");
    if (route && liveRun.points.length > 1) route.innerHTML = routeSvg(liveRun.points, "Live route");
    const splits = $("runLiveSplits");
    if (splits) splits.innerHTML = liveRun.splits.length
      ? liveRun.splits.map((s, i) => `<span class="split-chip">km ${i + 1} · ${fmtPace(s)}</span>`).join("")
      : '<span class="muted">Splits appear every kilometre.</span>';
  }
  function runCard() {
    const card = document.createElement("div"); card.className = "card run-card";
    const week = runWeekStats(todayKey());
    const latest = ctx.getRuns().at(-1);
    card.innerHTML = `<h3>🏃 Run tracking</h3>
      <p class="muted">${liveRun
        ? `Run in progress: ${(liveRun.distanceM / 1000).toFixed(2)} km · ${fmtDuration(liveElapsedSec())}`
        : latest
          ? `Last run ${esc(shortDate(latest.date))}: ${(latest.distanceM / 1000).toFixed(2)} km at ${fmtPace(paceSecPerKm(latest.distanceM, latest.movingSec))} /km · this week ${(week.distanceM / 1000).toFixed(1)} km`
          : "Start a GPS run from the app — live distance, pace, splits and GPS strength. No subscription, route stays private."}</p>`;
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "btn primary";
    btn.textContent = liveRun ? "Open live run" : "🏃 Start a run";
    btn.onclick = () => {
      ctx.setAnalysisTab("run");
      document.querySelector('[data-tab="dashboard"]')?.click();
      renderDashboard();
    };
    card.appendChild(btn);
    return card;
  }
  function weeklyRunTrendSvg() {
    const weeks = [];
    for (let w = 7; w >= 0; w--) {
      const end = addDays(ctx.getSelectedDate(), -7 * w);
      weeks.push({ end, ...runWeekStats(end) });
    }
    const max = Math.max(1, ...weeks.map((x) => x.distanceM));
    const bw = 700 / weeks.length;
    const rects = weeks.map((x, i) => {
      const h = x.distanceM ? Math.max(3, (x.distanceM / max) * 120) : 0;
      return `${h ? `<rect x="${i * bw + 12}" y="${150 - h}" width="${bw - 24}" height="${h}" rx="4" fill="#22c55e"/>
        <text x="${i * bw + bw / 2}" y="${142 - h}" font-size="11" text-anchor="middle">${(x.distanceM / 1000).toFixed(1)}</text>` : ""}
        <text x="${i * bw + bw / 2}" y="168" font-size="11" text-anchor="middle" fill="#5f6b64">${esc(shortDate(x.end).split(" ").slice(1).join(" "))}</text>`;
    }).join("");
    return `<svg class="chart" viewBox="0 0 700 180" role="img" aria-label="Weekly run distance trend">${rects}</svg>
      <p class="muted">Weekly distance (km), last 8 weeks. ${weeks.at(-1).avgPace
        ? `This week's average pace ${fmtPace(weeks.at(-1).avgPace)} /km.` : "No runs this week yet."}</p>`;
  }
  function renderRunAnalysis() {
    const week = runWeekStats(ctx.getSelectedDate());
    const view = ctx.getRuns().find((r) => r.id === runViewId) || ctx.getRuns().at(-1) || null;
    const live = liveRun && ["waiting", "running", "paused", "error"].includes(liveRun.status);
    const history = [...ctx.getRuns()].reverse().slice(0, 30).map((r) => `<tr>
        <td><button type="button" class="link-btn" data-run-view="${esc(r.id)}">${esc(shortDate(r.date))}</button></td>
        <td>${(r.distanceM / 1000).toFixed(2)} km</td><td>${fmtDuration(r.durationSec)}</td>
        <td>${fmtPace(paceSecPerKm(r.distanceM, r.movingSec))} /km</td>
        <td>${r.hrAvgBpm ? `${r.hrAvgBpm} bpm` : "–"}</td><td>${esc(r.source)}</td>
        <td><button type="button" class="btn small ghost" data-run-delete="${esc(r.id)}">Delete</button></td></tr>`).join("");
    return `
    <p class="analysis-range">Live GPS runs · no subscription · route stays in your own sandbox/browser</p>
    <div class="card run-live-card">
      <h2>${live ? "🏃 Live run" : "🏃 Start a run"}</h2>
      ${live ? `
        <div class="run-live-grid">
          <div><strong id="runLiveDistance">${(liveRun.distanceM / 1000).toFixed(2)} km</strong><span>distance</span></div>
          <div><strong id="runLiveTime">${fmtDuration(liveElapsedSec())}</strong><span>time</span></div>
          <div><strong id="runLivePace">${fmtPace(liveCurrentPace())} /km</strong><span>current pace</span></div>
          <div><strong id="runLiveAvgPace">${fmtPace(paceSecPerKm(liveRun.distanceM, liveRun.movingSec))} /km</strong><span>avg pace</span></div>
        </div>
        <p class="gps-row" id="runLiveGps">${gpsBarsHtml(liveRun.accuracyM)}</p>
        <p class="muted" id="runLiveStatus" role="status"></p>
        <div id="runLiveRoute">${liveRun.points.length > 1 ? routeSvg(liveRun.points, "Live route") : ""}</div>
        <div class="split-row" id="runLiveSplits"></div>
        <div class="btn-row run-controls">
          ${liveRun.status === "paused"
            ? '<button type="button" class="btn primary big" id="runResumeBtn">▶ Resume</button>'
            : '<button type="button" class="btn big" id="runPauseBtn">⏸ Pause</button>'}
          <button type="button" class="btn primary big" id="runFinishBtn">⏹ Finish &amp; save</button>
          <button type="button" class="btn ghost" id="runDiscardBtn">Discard</button>
        </div>`
      : `
        <p class="muted">Live distance, current/average pace, per-km splits, GPS strength and route —
        using your phone's GPS. <strong>Heart rate is not live</strong> in a web app: in Muse it can be
        attached afterwards from Apple Health. Keep this screen on during the run — locking the phone
        may pause GPS. Your route is saved only in your own sandbox/browser and is never sent to your buddy.</p>
        <button type="button" class="btn primary big" id="runStartBtn">▶ Start GPS run</button>
        ${liveRun?.error ? `<p class="run-error" role="alert">${esc(liveRun.error)}</p>` : ""}`}
    </div>
    ${statCards([[`${(week.distanceM / 1000).toFixed(1)} km`, "this week"],
                 [`${week.count}`, "runs this week"],
                 [week.avgPace ? `${fmtPace(week.avgPace)} /km` : "–", "avg pace"],
                 [`${(week.longestM / 1000).toFixed(1)} km`, "longest this week"]])}
    <div class="card"><h2>Weekly distance &amp; pace trend</h2>${weeklyRunTrendSvg()}
      ${analyseButton("run", "runs")}</div>
    ${view ? `<div class="card"><h2>Run · ${esc(prettyDate(view.date))}</h2>
      <p>${(view.distanceM / 1000).toFixed(2)} km · ${fmtDuration(view.durationSec)} ·
      avg pace ${fmtPace(paceSecPerKm(view.distanceM, view.movingSec))} /km
      ${view.hrAvgBpm ? `· avg HR ${view.hrAvgBpm} bpm${view.hrMaxBpm ? ` (max ${view.hrMaxBpm})` : ""}` : "· heart rate attaches after Apple Health sync in Muse"}
      · ${esc(view.source)}${view.notes ? ` · ${esc(view.notes)}` : ""}</p>
      ${routeSvg(view.route)}
      ${view.splits.length ? `<div class="split-row">${view.splits.map((s, i) =>
        `<span class="split-chip">km ${i + 1} · ${fmtPace(s)}</span>`).join("")}</div>` : ""}
    </div>` : emptyState("No runs yet — start a GPS run above, or add one manually below.")}
    <div class="card"><h2>Add a run manually</h2>
      <p class="muted">For treadmill or unrecorded runs. Pace is calculated for you.</p>
      <div class="grid2">
        <label>Date <input id="manualRunDate" type="date" value="${esc(ctx.getSelectedDate())}" max="${todayKey()}"></label>
        <label>Distance (km) <input id="manualRunKm" type="number" min="0" step="0.01" placeholder="e.g. 5.2"></label>
        <label>Time (minutes) <input id="manualRunMin" type="number" min="0" step="0.1" placeholder="e.g. 32.5"></label>
        <label>Notes <input id="manualRunNotes" type="text" placeholder="optional"></label>
      </div>
      <button type="button" class="btn primary" id="manualRunSave">Save manual run</button>
      <p class="muted" id="manualRunMsg" role="status"></p>
    </div>
    ${ctx.getRuns().length ? `<div class="card"><h2>Run history</h2><div class="table-wrap"><table>
      <tr><th>Date</th><th>Distance</th><th>Time</th><th>Avg pace</th><th>Avg HR</th><th>Source</th><th></th></tr>
      ${history}</table></div></div>` : ""}`;
  }
  function bindRunAnalysis(root) {
    const on = (id, fn) => { const el = root.querySelector(`#${id}`); if (el) el.onclick = fn; };
    on("runStartBtn", startLiveRun);
    on("runPauseBtn", pauseLiveRun);
    on("runResumeBtn", resumeLiveRun);
    on("runFinishBtn", finishLiveRun);
    on("runDiscardBtn", discardLiveRun);
    on("manualRunSave", async () => {
      const date = root.querySelector("#manualRunDate")?.value || todayKey();
      const km = +root.querySelector("#manualRunKm")?.value;
      const min = +root.querySelector("#manualRunMin")?.value;
      const msg = root.querySelector("#manualRunMsg");
      const run = sanitizeRun({ id: `run-${Date.now()}`, date,
        startedAt: `${date}T12:00:00`, distanceM: km * 1000, durationSec: min * 60,
        movingSec: min * 60, splits: [], route: [], source: "manual",
        notes: root.querySelector("#manualRunNotes")?.value || "" });
      if (!run) { if (msg) msg.textContent = "Enter a valid date, distance (km) and time (minutes)."; return; }
      ctx.setRuns(sanitizeRuns([...ctx.getRuns(), run])); runViewId = run.id;
      syncWorkoutRunKm(run.date);
      await persist(); renderAll();
    });
    root.querySelectorAll("[data-run-view]").forEach((b) => {
      b.onclick = () => { runViewId = b.dataset.runView; renderDashboard(); };
    });
    root.querySelectorAll("[data-run-delete]").forEach((b) => {
      b.onclick = async () => {
        const run = ctx.getRuns().find((r) => r.id === b.dataset.runDelete);
        if (!run || !confirm(`Delete the ${(run.distanceM / 1000).toFixed(2)} km run on ${prettyDate(run.date)}?`)) return;
        ctx.setRuns(ctx.getRuns().filter((r) => r.id !== run.id));
        if (runViewId === run.id) runViewId = null;
        syncWorkoutRunKm(run.date);
        await persist(); renderAll();
      };
    });
    updateLiveRunDom();
  }


  return {
    sanitizeRun, sanitizeRuns, runsOn, syncWorkoutRunKm, runsSummaryText,
    runWeekStats, runSummaryLine, routeSvg, runCard, renderRunAnalysis,
    bindRunAnalysis, fmtDuration, fmtPace, paceSecPerKm, haversineM,
    gpsStrength, downsampleRoute,
    // Erase-all: stop any live session and forget the detail selection.
    reset() { if (liveRun) stopLiveRunWatch(); liveRun = null; runViewId = null; },
    // Screen back in foreground mid-run: re-acquire the wake lock.
    onVisible() { if (liveRun?.status === "running") requestWakeLock(); },
  };
}
