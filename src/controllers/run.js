// Live GPS activity tracking (Run / Walk / Cycling) for the Daily
// Accountability Tracker. Activities share one GPS engine with per-activity
// filtering thresholds (src/models/activities.js): pace (min/km) for
// run/walk, speed (km/h) for cycling. Legacy saved runs migrate to
// type "run". Route coordinates stay in the user's own sandbox/browser
// only and are NEVER put in the buddy summary, CSV or analysis prompts;
// each activity type reaches the buddy summary only via its own opt-in
// checkbox (default off). Heart rate is not live in a web app: Muse
// copies attach Apple Health HR afterwards via the contextual host hook
// (src/services/health.js); Claude/browser copies use manual HR entry.
import { ACTIVITY_TYPES, ACTIVITY_DEFS, activityDef, sanitizeActivity,
         sanitizeActivities, sanitizeActivityType, isGpsJump,
         estimateActivityCalories, activitySummaryOptIns,
         syncDayWorkoutFromActivities, downsampleRoute, paceSecPerKm,
         speedKmh, fmtSpeedKmh } from "../models/activities.js";
export function createRunTracker(ctx) {
  const { esc, round, $, addDays, todayKey, shortDate, prettyDate, getDay,
          statCards, analyseButton, emptyState, persist, renderAll,
          renderDashboard } = ctx;
  let liveRun = null;               // in-progress GPS activity, or null
  let runViewId = null;             // activity shown in Analyse > Activity detail
  let selectedType = "run";         // activity picker selection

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
  const fmtPace = (secPerKm) => secPerKm == null || !Number.isFinite(secPerKm)
    ? "–:--" : `${Math.floor(secPerKm / 60)}:${String(Math.round(secPerKm % 60)).padStart(2, "0")}`;
  // Headline metric: pace for run/walk, speed for cycling.
  const metricText = (type, distanceM, movingSec) =>
    activityDef(type).metric === "speed"
      ? `${fmtSpeedKmh(speedKmh(distanceM, movingSec))} km/h`
      : `${fmtPace(paceSecPerKm(distanceM, movingSec))} /km`;
  const metricLabel = (type) =>
    activityDef(type).metric === "speed" ? "avg speed" : "avg pace";
  const splitChip = (type, splitSec, i) => activityDef(type).metric === "speed"
    ? `<span class="split-chip">km ${i + 1} · ${fmtDuration(splitSec)} · ${fmtSpeedKmh(3600 / splitSec)} km/h</span>`
    : `<span class="split-chip">km ${i + 1} · ${fmtPace(splitSec)}</span>`;
  const caloriesText = (a) => a.caloriesKcal == null ? ""
    : `~${a.caloriesKcal} kcal (rough MET estimate${a.calorieWeightAssumed ? ", assumes 70 kg" : ""})`;
  function currentWeightKg() {
    const m = [...(ctx.state.measurements || [])].reverse()
      .find((x) => x.weightKg >= 20 && x.weightKg <= 400);
    if (m) return m.weightKg;
    const w = getDay(ctx.getSelectedDate())?.body?.weightKg;
    return w >= 20 && w <= 400 ? w : null;
  }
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
  // Back-compat names: sanitizeRun/sanitizeRuns now handle all activity
  // types and migrate legacy entries (no type) to type "run".
  const sanitizeRun = sanitizeActivity;
  const sanitizeRuns = sanitizeActivities;
  const runsOn = (key, type = null) => ctx.getRuns()
    .filter((r) => r.date === key && (!type || r.type === type));
  const activitiesOn = runsOn;
  function syncWorkoutRunKm(key) {
    // Mirrors activities into workout chips/km; steps are never touched
    // (cycling is not steps; walk/run steps would double-count).
    syncDayWorkoutFromActivities(getDay(key), runsOn(key));
  }
  const syncWorkoutFromActivities = syncWorkoutRunKm;
  function activityWeekStats(endKey = ctx.getSelectedDate(), type = null) {
    const start = addDays(endKey, -6);
    const inWeek = ctx.getRuns().filter((r) => r.date >= start && r.date <= endKey
      && (!type || r.type === type));
    const distanceM = inWeek.reduce((s, r) => s + r.distanceM, 0);
    const movingSec = inWeek.reduce((s, r) => s + r.movingSec, 0);
    return { runs: inWeek, activities: inWeek, count: inWeek.length, distanceM, movingSec,
             avgPace: paceSecPerKm(distanceM, movingSec),
             avgSpeedKmh: speedKmh(distanceM, movingSec),
             caloriesKcal: inWeek.reduce((s, r) => s + (r.caloriesKcal || 0), 0),
             longestM: inWeek.reduce((m, r) => Math.max(m, r.distanceM), 0) };
  }
  const runWeekStats = (endKey, type = null) => activityWeekStats(endKey, type);
  function activitiesSummaryText() {
    if (!ctx.getRuns().length) return "No activities recorded yet.";
    const lines = ctx.getRuns().slice(-12).map((r) => {
      const def = activityDef(r.type);
      return `${r.date} ${def.label}: ${(r.distanceM / 1000).toFixed(2)} km in ${fmtDuration(r.durationSec)}`
        + ` (${metricLabel(r.type)} ${metricText(r.type, r.distanceM, r.movingSec)}, ${r.source}`
        + `${r.hrAvgBpm ? `, avg HR ${r.hrAvgBpm} bpm` : ""}`
        + `${r.caloriesKcal ? `, ~${r.caloriesKcal} kcal rough MET estimate` : ""})`;
    });
    const perType = ACTIVITY_TYPES.map((t) => {
      const w = activityWeekStats(ctx.getSelectedDate(), t);
      return `${ACTIVITY_DEFS[t].label} ${(w.distanceM / 1000).toFixed(1)} km (${w.count})`;
    }).join(", ");
    return `Activities (route coordinates never included):\n${lines.join("\n")}`
      + `\nLast 7 days: ${perType}.`;
  }
  const runsSummaryText = activitiesSummaryText;
  // Buddy-summary activity lines. CONSENT RULE: a type appears ONLY when
  // its own opt-in checkbox is ticked (all default OFF; legacy run opt-in
  // covers Run only). Distance/time/pace-or-speed only — route never.
  function activitySummaryLines(key = ctx.getSelectedDate()) {
    const optIns = activitySummaryOptIns(ctx.state.settings);
    const lines = [];
    for (const type of ACTIVITY_TYPES) {
      if (!optIns[type]) continue;
      const list = runsOn(key, type);
      if (!list.length) continue;
      const def = ACTIVITY_DEFS[type];
      const distanceM = list.reduce((s, r) => s + r.distanceM, 0);
      const movingSec = list.reduce((s, r) => s + r.movingSec, 0);
      lines.push(`• ${def.label} - ${(distanceM / 1000).toFixed(2)} km in ${fmtDuration(movingSec)}`
        + ` (${metricLabel(type)} ${metricText(type, distanceM, movingSec)}) ${def.emoji}`);
    }
    return lines.length ? lines.join("\n") : null;
  }
  const runSummaryLine = activitySummaryLines;
  // Route polyline on a plain SVG canvas: no map tiles, no API keys, no
  // location data sent anywhere. Scaled to fit, north up.
  function routeSvg(route, label = "Activity route") {
    const pts = (route || []).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
    if (pts.length < 2)
      return '<p class="muted">No GPS route for this activity (manual entry or GPS was off).</p>';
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

  // ---- health attach (contextual; manual entries never overwritten)
  // Apple Health HR for ONE finished activity (Muse host hook pushes via
  // window.__trackerSyncActivityHr, or answers __trackerFetchActivityHr).
  // A manually entered HR is kept; only missing/health HR is replaced.
  function applyHealthActivityHr(idOrActivity, hrAvgBpm, hrMaxBpm) {
    const id = typeof idOrActivity === "string" ? idOrActivity : idOrActivity?.id;
    const activity = ctx.getRuns().find((r) => r.id === id);
    if (!activity) return { applied: false, reason: "activity not found" };
    if (activity.hrSource === "manual" && (activity.hrAvgBpm || activity.hrMaxBpm))
      return { applied: false, reason: "manual heart rate kept", id };
    const clean = sanitizeActivity({ ...activity, hrAvgBpm, hrMaxBpm, hrSource: "health" });
    if (!clean || (clean.hrAvgBpm == null && clean.hrMaxBpm == null))
      return { applied: false, reason: "invalid heart rate", id };
    ctx.setRuns(sanitizeRuns(ctx.getRuns().map((r) => r.id === id ? clean : r)));
    return { applied: true, id, hrAvgBpm: clean.hrAvgBpm, hrMaxBpm: clean.hrMaxBpm };
  }
  async function attachHealthHr(activity) {
    // Contextual only: ask the host about this one activity, route stripped.
    const fetchHr = typeof window !== "undefined"
      ? window.__trackerFetchActivityHr : null;
    if (typeof fetchHr !== "function")
      return { applied: false, reason: "no health host hook; enter HR manually" };
    try {
      const { route, ...rest } = activity;
      const hr = await fetchHr(rest);
      if (!hr) return { applied: false, reason: "no matching Apple Health workout/HR yet" };
      return applyHealthActivityHr(activity.id, hr.hrAvgBpm, hr.hrMaxBpm);
    } catch {
      return { applied: false, reason: "health HR attach failed" };
    }
  }
  // Apple Health steps for one date. Manual steps are NEVER overwritten,
  // and activities never add to steps (no double-count; cycling ≠ steps).
  function applyHealthSteps(date, steps) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || !(steps >= 0))
      return { applied: false, reason: "invalid steps" };
    const d = getDay(date);
    if (d.stepsSource === "manual" && d.steps > 0)
      return { applied: false, reason: "manual steps kept", date };
    d.steps = Math.round(steps); d.stepsSource = "health";
    return { applied: true, date, steps: d.steps };
  }

  // ---- live GPS session (in-memory only until Finish saves it)
  function newLiveRun(type) {
    return { type: sanitizeActivityType(type), status: "waiting", watchId: null,
      timerId: null, wakeLock: null,
      startedAtMs: Date.now(), accumulatedMs: 0, resumedAtMs: null,
      distanceM: 0, movingSec: 0, lastPoint: null, lastAcceptedAtMs: null,
      points: [], segments: [], splits: [], nextSplitM: 1000, splitStartSec: 0,
      accuracyM: null, error: "", rejected: 0 };
  }
  const liveElapsedSec = () => !liveRun ? 0
    : (liveRun.accumulatedMs + (liveRun.resumedAtMs ? Date.now() - liveRun.resumedAtMs : 0)) / 1000;
  function liveCurrentMetric() {
    if (!liveRun) return null;
    const cutoff = Date.now() - 30000; // smoothed over the last 30 seconds
    const recent = liveRun.segments.filter((s) => s.atMs >= cutoff);
    const dist = recent.reduce((s, x) => s + x.distM, 0);
    const time = recent.reduce((s, x) => s + x.dtSec, 0);
    return dist >= 20 && time > 0 ? metricText(liveRun.type, dist, time) : null;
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
    const def = activityDef(liveRun.type);
    const distM = haversineM(liveRun.lastPoint, point);
    const dtSec = Math.max(0, (nowMs - liveRun.lastAcceptedAtMs) / 1000);
    // Per-activity filtering: ignore very inaccurate fixes, tiny jitter,
    // and jumps faster than this activity can plausibly move (a cycling
    // descent is kept; the same jump on a walk is a GPS teleport).
    if ((liveRun.accuracyM != null && liveRun.accuracyM > 50)
        || isGpsJump(liveRun.type, distM, dtSec)) {
      liveRun.rejected++; updateLiveRunDom(); return;
    }
    if (distM < def.minSegmentM) { updateLiveRunDom(); return; }
    const prevDistanceM = liveRun.distanceM;
    liveRun.distanceM += distM;
    if (dtSec > 0 && distM / dtSec > def.movingSpeedMps) liveRun.movingSec += dtSec;
    liveRun.segments.push({ atMs: Date.now(), distM, dtSec });
    liveRun.segments = liveRun.segments.filter((s) => s.atMs >= Date.now() - 60000);
    liveRun.points.push({ ...point, t: Math.round(liveElapsedSec()) });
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
    const label = activityDef(liveRun.type).label.toLowerCase();
    liveRun.error = err?.code === 1
      ? `Location permission denied. Allow location for this app/browser in Settings, then tap Start again. You can still add the ${label} manually below.`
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
  function startLiveRun(type = selectedType) {
    if (liveRun && ["waiting", "running", "paused"].includes(liveRun.status)) return;
    selectedType = sanitizeActivityType(type);
    liveRun = newLiveRun(selectedType);
    if (!navigator.geolocation?.watchPosition) {
      liveRun.error = "GPS (geolocation) is not supported in this browser/app view. "
        + "Open the tracker in Muse or your phone browser with location enabled, or add the activity manually below.";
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
    const def = activityDef(liveRun.type);
    const durationSec = liveElapsedSec();
    if (liveRun.distanceM < 50 || durationSec < 10) {
      if (!confirm(`This ${def.label.toLowerCase()} is very short / has almost no GPS distance. Save it anyway?`)) return;
    }
    const movingSec = Math.max(1, Math.min(liveRun.movingSec || durationSec, durationSec));
    const run = sanitizeRun({
      id: `${liveRun.type}-${Date.now()}`, type: liveRun.type, date: todayKey(),
      startedAt: new Date(liveRun.startedAtMs).toISOString(),
      distanceM: liveRun.distanceM, durationSec, movingSec,
      splits: liveRun.splits, route: downsampleRoute(liveRun.points, RUN_MAX_ROUTE_POINTS),
      source: "gps", notes: "", weightKg: currentWeightKg(),
    });
    stopLiveRunWatch(); liveRun = null;
    if (run) {
      ctx.setRuns(sanitizeRuns([...ctx.getRuns(), run])); runViewId = run.id;
      syncWorkoutRunKm(run.date);
      await persist();
      // Contextual HR attach for just this activity (Muse/Apple Health);
      // no host hook (Claude/browser) simply leaves manual HR entry.
      const attached = await attachHealthHr(run);
      if (attached.applied) await persist();
    }
    renderAll();
  }
  function discardLiveRun() {
    if (liveRun && liveRun.distanceM > 50
        && !confirm(`Discard this ${activityDef(liveRun.type).label.toLowerCase()}? It will not be saved.`)) return;
    stopLiveRunWatch(); liveRun = null; renderDashboard();
  }
  function updateLiveRunDom() {
    if (!liveRun) return;
    const set = (id, text) => { const el = $(id); if (el) el.textContent = text; };
    const est = estimateActivityCalories({ type: liveRun.type,
      distanceM: liveRun.distanceM, movingSec: liveRun.movingSec,
      weightKg: currentWeightKg() });
    set("runLiveDistance", `${(liveRun.distanceM / 1000).toFixed(2)} km`);
    set("runLiveTime", fmtDuration(liveElapsedSec()));
    set("runLivePace", liveCurrentMetric() || (activityDef(liveRun.type).metric === "speed" ? "– km/h" : "–:-- /km"));
    set("runLiveAvgPace", metricText(liveRun.type, liveRun.distanceM, liveRun.movingSec));
    set("runLiveCalories", est ? `~${est.kcal} kcal est.` : "– kcal");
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
      ? liveRun.splits.map((s, i) => splitChip(liveRun.type, s, i)).join("")
      : '<span class="muted">Splits appear every kilometre.</span>';
  }
  function activityPickerHtml() {
    return `<div class="segmented activity-picker" role="tablist" aria-label="Activity type">
      ${ACTIVITY_TYPES.map((t) => `<button type="button" role="tab" data-activity-type="${t}"
        class="${t === selectedType ? "active" : ""}" aria-selected="${t === selectedType}">${ACTIVITY_DEFS[t].emoji} ${ACTIVITY_DEFS[t].label}</button>`).join("")}
    </div>`;
  }
  function runCard() {
    const card = document.createElement("div"); card.className = "card run-card";
    const week = activityWeekStats(todayKey());
    const latest = ctx.getRuns().at(-1);
    card.innerHTML = `<h3>🏃🚶🚴 Activity tracking</h3>
      <p class="muted">${liveRun
        ? `${activityDef(liveRun.type).label} in progress: ${(liveRun.distanceM / 1000).toFixed(2)} km · ${fmtDuration(liveElapsedSec())}`
        : latest
          ? `Last ${activityDef(latest.type).label.toLowerCase()} ${esc(shortDate(latest.date))}: ${(latest.distanceM / 1000).toFixed(2)} km at ${metricText(latest.type, latest.distanceM, latest.movingSec)} · this week ${(week.distanceM / 1000).toFixed(1)} km all activities`
          : "Start a GPS run, walk or cycle from the app — live distance, pace or speed, splits and GPS strength. No subscription, route stays private."}</p>`;
    const row = document.createElement("div"); row.className = "btn-row";
    for (const t of ACTIVITY_TYPES) {
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "btn" + (t === "run" ? " primary" : "");
      btn.textContent = liveRun && liveRun.type === t
        ? `Open live ${ACTIVITY_DEFS[t].label.toLowerCase()}`
        : `${ACTIVITY_DEFS[t].emoji} ${ACTIVITY_DEFS[t].label}`;
      btn.onclick = () => {
        selectedType = t;
        ctx.setAnalysisTab("run");
        document.querySelector('[data-tab="dashboard"]')?.click();
        renderDashboard();
      };
      row.appendChild(btn);
    }
    card.appendChild(row);
    return card;
  }
  const activityCard = runCard;
  function weeklyActivityTrendSvg() {
    const weeks = [];
    for (let w = 7; w >= 0; w--) {
      const end = addDays(ctx.getSelectedDate(), -7 * w);
      weeks.push({ end, ...activityWeekStats(end) });
    }
    const max = Math.max(1, ...weeks.map((x) => x.distanceM));
    const bw = 700 / weeks.length;
    const rects = weeks.map((x, i) => {
      const h = x.distanceM ? Math.max(3, (x.distanceM / max) * 120) : 0;
      return `${h ? `<rect x="${i * bw + 12}" y="${150 - h}" width="${bw - 24}" height="${h}" rx="4" fill="#22c55e"/>
        <text x="${i * bw + bw / 2}" y="${142 - h}" font-size="11" text-anchor="middle">${(x.distanceM / 1000).toFixed(1)}</text>` : ""}
        <text x="${i * bw + bw / 2}" y="168" font-size="11" text-anchor="middle" fill="#5f6b64">${esc(shortDate(x.end).split(" ").slice(1).join(" "))}</text>`;
    }).join("");
    const perType = ACTIVITY_TYPES.map((t) => {
      const w = activityWeekStats(ctx.getSelectedDate(), t);
      return `${ACTIVITY_DEFS[t].label} ${(w.distanceM / 1000).toFixed(1)} km`;
    }).join(" · ");
    return `<svg class="chart" viewBox="0 0 700 180" role="img" aria-label="Weekly activity distance trend">${rects}</svg>
      <p class="muted">Weekly distance (km, all activities), last 8 weeks. This week: ${perType}.</p>`;
  }
  function renderRunAnalysis() {
    const week = activityWeekStats(ctx.getSelectedDate());
    const view = ctx.getRuns().find((r) => r.id === runViewId) || ctx.getRuns().at(-1) || null;
    const live = liveRun && ["waiting", "running", "paused", "error"].includes(liveRun.status);
    const liveDef = live ? activityDef(liveRun.type) : activityDef(selectedType);
    const history = [...ctx.getRuns()].reverse().slice(0, 30).map((r) => `<tr>
        <td><button type="button" class="link-btn" data-run-view="${esc(r.id)}">${esc(shortDate(r.date))}</button></td>
        <td>${activityDef(r.type).emoji} ${activityDef(r.type).label}</td>
        <td>${(r.distanceM / 1000).toFixed(2)} km</td><td>${fmtDuration(r.durationSec)}</td>
        <td>${metricText(r.type, r.distanceM, r.movingSec)}</td>
        <td>${r.caloriesKcal ? `~${r.caloriesKcal}` : "–"}</td>
        <td>${r.hrAvgBpm ? `${r.hrAvgBpm} bpm` : "–"}</td><td>${esc(r.source)}</td>
        <td><button type="button" class="btn small ghost" data-run-delete="${esc(r.id)}">Delete</button></td></tr>`).join("");
    const hostHr = typeof window !== "undefined"
      && typeof window.__trackerFetchActivityHr === "function";
    return `
    <p class="analysis-range">Live GPS run / walk / cycling · no subscription · route stays in your own sandbox/browser</p>
    <div class="card run-live-card">
      <h2>${live ? `${liveDef.emoji} Live ${liveDef.label.toLowerCase()}` : "🏃🚶🚴 Start an activity"}</h2>
      ${live ? `
        <div class="run-live-grid">
          <div><strong id="runLiveDistance">${(liveRun.distanceM / 1000).toFixed(2)} km</strong><span>distance</span></div>
          <div><strong id="runLiveTime">${fmtDuration(liveElapsedSec())}</strong><span>time</span></div>
          <div><strong id="runLivePace">${liveCurrentMetric() || "–"}</strong><span>current ${liveDef.metric === "speed" ? "speed" : "pace"}</span></div>
          <div><strong id="runLiveAvgPace">${metricText(liveRun.type, liveRun.distanceM, liveRun.movingSec)}</strong><span>${metricLabel(liveRun.type)}</span></div>
          <div><strong id="runLiveCalories">– kcal</strong><span>calories (rough MET estimate)</span></div>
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
        ${activityPickerHtml()}
        <p class="muted">Live distance, current/average ${liveDef.metric === "speed" ? "speed (km/h)" : "pace"}, per-km splits, GPS strength,
        route and a rough MET calorie estimate — using your phone's GPS. <strong>Heart rate is not live</strong>
        in a web app: in Muse it can be attached afterwards from Apple Health; elsewhere enter it manually.
        Keep this screen on — locking the phone may pause GPS. Your route is saved only in your own
        sandbox/browser and is never sent to your buddy. Cycling never counts as steps, and walk/run
        activities never add to your step total (no double-counting).</p>
        <button type="button" class="btn primary big" id="runStartBtn">▶ Start GPS ${liveDef.label.toLowerCase()}</button>
        ${liveRun?.error ? `<p class="run-error" role="alert">${esc(liveRun.error)}</p>` : ""}`}
    </div>
    ${statCards(ACTIVITY_TYPES.map((t) => {
        const w = activityWeekStats(ctx.getSelectedDate(), t);
        return [`${(w.distanceM / 1000).toFixed(1)} km`,
          `${ACTIVITY_DEFS[t].label.toLowerCase()} this week (${w.count})`];
      }).concat([[`${(week.distanceM / 1000).toFixed(1)} km`, "all activities this week"]]))}
    <div class="card"><h2>Weekly distance trend</h2>${weeklyActivityTrendSvg()}
      ${analyseButton("run", "activities")}</div>
    ${view ? `<div class="card"><h2>${activityDef(view.type).emoji} ${activityDef(view.type).label} · ${esc(prettyDate(view.date))}</h2>
      <p>${(view.distanceM / 1000).toFixed(2)} km · ${fmtDuration(view.durationSec)} ·
      ${metricLabel(view.type)} ${metricText(view.type, view.distanceM, view.movingSec)}
      ${view.caloriesKcal ? `· ${caloriesText(view)}` : ""}
      ${view.hrAvgBpm ? `· avg HR ${view.hrAvgBpm} bpm${view.hrMaxBpm ? ` (max ${view.hrMaxBpm})` : ""} (${view.hrSource === "health" ? "Apple Health" : "manual"})` : "· no heart rate yet"}
      · ${esc(view.source)}${view.notes ? ` · ${esc(view.notes)}` : ""}</p>
      ${routeSvg(view.route, `${activityDef(view.type).label} route`)}
      ${view.splits.length ? `<div class="split-row">${view.splits.map((s, i) =>
        splitChip(view.type, s, i)).join("")}</div>` : ""}
      <div class="grid2">
        <label>Avg HR (bpm, manual) <input id="activityHrAvg" type="number" min="30" max="230" step="1" value="${view.hrAvgBpm ?? ""}"></label>
        <label>Max HR (bpm, manual) <input id="activityHrMax" type="number" min="30" max="230" step="1" value="${view.hrMaxBpm ?? ""}"></label>
      </div>
      <div class="btn-row">
        <button type="button" class="btn" id="activityHrSave">Save manual HR</button>
        ${hostHr ? '<button type="button" class="btn" id="activityHrAttach">Attach Apple Health HR</button>' : ""}
      </div>
      <p class="muted" id="activityHrMsg" role="status">${hostHr
        ? "Apple Health HR attaches to this activity only; a manual HR is never overwritten."
        : "No Apple Health host here (Claude/browser): enter HR manually if you have it."}</p>
    </div>` : emptyState("No activities yet — start a GPS run, walk or cycle above, or add one manually below.")}
    <div class="card"><h2>Add an activity manually</h2>
      <p class="muted">For treadmill, trainer or unrecorded activities. Pace/speed and a rough MET calorie estimate are calculated for you.</p>
      <div class="grid2">
        <label>Activity <select id="manualRunType">${ACTIVITY_TYPES.map((t) =>
          `<option value="${t}"${t === selectedType ? " selected" : ""}>${ACTIVITY_DEFS[t].emoji} ${ACTIVITY_DEFS[t].label}</option>`).join("")}</select></label>
        <label>Date <input id="manualRunDate" type="date" value="${esc(ctx.getSelectedDate())}" max="${todayKey()}"></label>
        <label>Distance (km) <input id="manualRunKm" type="number" min="0" step="0.01" placeholder="e.g. 5.2"></label>
        <label>Time (minutes) <input id="manualRunMin" type="number" min="0" step="0.1" placeholder="e.g. 32.5"></label>
        <label>Avg HR (bpm, optional) <input id="manualRunHr" type="number" min="30" max="230" step="1"></label>
        <label>Notes <input id="manualRunNotes" type="text" placeholder="optional"></label>
      </div>
      <button type="button" class="btn primary" id="manualRunSave">Save manual activity</button>
      <p class="muted" id="manualRunMsg" role="status"></p>
    </div>
    ${ctx.getRuns().length ? `<div class="card"><h2>Activity history</h2><div class="table-wrap"><table>
      <tr><th>Date</th><th>Activity</th><th>Distance</th><th>Time</th><th>Avg pace/speed</th><th>~kcal est.</th><th>Avg HR</th><th>Source</th><th></th></tr>
      ${history}</table></div></div>` : ""}`;
  }
  const renderActivityAnalysis = renderRunAnalysis;
  function bindRunAnalysis(root) {
    const on = (id, fn) => { const el = root.querySelector(`#${id}`); if (el) el.onclick = fn; };
    root.querySelectorAll("[data-activity-type]").forEach((b) => {
      b.onclick = () => { selectedType = sanitizeActivityType(b.dataset.activityType); renderDashboard(); };
    });
    on("runStartBtn", () => startLiveRun(selectedType));
    on("runPauseBtn", pauseLiveRun);
    on("runResumeBtn", resumeLiveRun);
    on("runFinishBtn", finishLiveRun);
    on("runDiscardBtn", discardLiveRun);
    on("manualRunSave", async () => {
      const type = sanitizeActivityType(root.querySelector("#manualRunType")?.value);
      selectedType = type;
      const date = root.querySelector("#manualRunDate")?.value || todayKey();
      const km = +root.querySelector("#manualRunKm")?.value;
      const min = +root.querySelector("#manualRunMin")?.value;
      const hrAvg = root.querySelector("#manualRunHr")?.value;
      const msg = root.querySelector("#manualRunMsg");
      const run = sanitizeRun({ id: `${type}-${Date.now()}`, type, date,
        startedAt: `${date}T12:00:00`, distanceM: km * 1000, durationSec: min * 60,
        movingSec: min * 60, splits: [], route: [], source: "manual",
        hrAvgBpm: hrAvg === "" ? null : +hrAvg, hrSource: "manual",
        weightKg: currentWeightKg(),
        notes: root.querySelector("#manualRunNotes")?.value || "" });
      if (!run) { if (msg) msg.textContent = "Enter a valid date, distance (km) and time (minutes)."; return; }
      ctx.setRuns(sanitizeRuns([...ctx.getRuns(), run])); runViewId = run.id;
      syncWorkoutRunKm(run.date);
      await persist(); renderAll();
    });
    on("activityHrSave", async () => {
      const view = ctx.getRuns().find((r) => r.id === runViewId) || ctx.getRuns().at(-1);
      const msg = root.querySelector("#activityHrMsg");
      if (!view) return;
      const avg = root.querySelector("#activityHrAvg")?.value;
      const max = root.querySelector("#activityHrMax")?.value;
      const clean = sanitizeActivity({ ...view,
        hrAvgBpm: avg === "" ? null : +avg, hrMaxBpm: max === "" ? null : +max,
        hrSource: "manual" });
      if (!clean || (clean.hrAvgBpm == null && clean.hrMaxBpm == null)) {
        if (msg) msg.textContent = "Enter an avg and/or max HR between 30 and 230 bpm.";
        return;
      }
      ctx.setRuns(sanitizeRuns(ctx.getRuns().map((r) => r.id === view.id ? clean : r)));
      await persist(); renderAll();
    });
    on("activityHrAttach", async () => {
      const view = ctx.getRuns().find((r) => r.id === runViewId) || ctx.getRuns().at(-1);
      const msg = root.querySelector("#activityHrMsg");
      if (!view) return;
      const r = await attachHealthHr(view);
      if (r.applied) { await persist(); renderAll(); }
      else if (msg) msg.textContent = `Apple Health HR not attached: ${r.reason}. Manual HR entry still works.`;
    });
    root.querySelectorAll("[data-run-view]").forEach((b) => {
      b.onclick = () => { runViewId = b.dataset.runView; renderDashboard(); };
    });
    root.querySelectorAll("[data-run-delete]").forEach((b) => {
      b.onclick = async () => {
        const run = ctx.getRuns().find((r) => r.id === b.dataset.runDelete);
        if (!run || !confirm(`Delete the ${(run.distanceM / 1000).toFixed(2)} km ${activityDef(run.type).label.toLowerCase()} on ${prettyDate(run.date)}?`)) return;
        ctx.setRuns(ctx.getRuns().filter((r) => r.id !== run.id));
        if (runViewId === run.id) runViewId = null;
        const kmField = { run: "runKm", walk: "walkKm", cycling: "cyclingKm" }[run.type];
        if (!runsOn(run.date, run.type).length) getDay(run.date).workout[kmField] = null;
        syncWorkoutRunKm(run.date);
        await persist(); renderAll();
      };
    });
    updateLiveRunDom();
  }
  const bindActivityAnalysis = bindRunAnalysis;

  return {
    sanitizeRun, sanitizeRuns, sanitizeActivity, sanitizeActivities,
    runsOn, activitiesOn, syncWorkoutRunKm, syncWorkoutFromActivities,
    runsSummaryText, activitiesSummaryText, runWeekStats, activityWeekStats,
    runSummaryLine, activitySummaryLines, routeSvg, runCard, activityCard,
    renderRunAnalysis, renderActivityAnalysis, bindRunAnalysis, bindActivityAnalysis,
    fmtDuration, fmtPace, paceSecPerKm, speedKmh, fmtSpeedKmh, metricText,
    haversineM, gpsStrength, downsampleRoute,
    applyHealthActivityHr, attachHealthHr, applyHealthSteps,
    getSelectedActivityType: () => selectedType,
    setSelectedActivityType: (t) => { selectedType = sanitizeActivityType(t); },
    reset() { if (liveRun) stopLiveRunWatch(); liveRun = null; runViewId = null; selectedType = "run"; },
    onVisible() { if (liveRun?.status === "running") requestWakeLock(); },
  };
}
