// Weekly body measurements + weight for the Daily Accountability Tracker.
// Extracted from app.js so no single JS file is too large to check in /
// paste as a Claude artifact. Behaviour is unchanged: app.js injects the
// shared state accessors and helpers via ctx, this module owns the
// measurement edit selection. Weight is manual entry OR Apple HealthKit
// sync (Muse copies); a manual weight is never overwritten by a sync.
export function createBodyTracker(ctx) {
  const { esc, round, $, addDays, todayKey, shortDate, prettyDate, getDay,
          goals, analyseButton, persist, renderAll, renderDashboard } = ctx;
  let measureEditDate = null;       // date being edited in Analyse > Body, or null = new

  // ---------------------------------------------------------- body measurements
  // Weekly (Sunday-morning) weight + tape measurements. Stored as a dated list
  // in the same storage blob; lengths always in cm, weight in kg — the
  // cm/inches toggle is display-only. Blank by default; no values baked in.
  const MEASURE_SITES = [
    { id: "neckCm", label: "Neck", hint: "around the base of the neck" },
    { id: "upperArmCm", label: "Upper arm", hint: "midway shoulder to elbow, arm relaxed" },
    { id: "chestCm", label: "Chest", hint: "fullest part, tape level under the arms" },
    { id: "waistCm", label: "Waist", hint: "narrowest point, usually just above the navel" },
    { id: "hipsCm", label: "Hips", hint: "fullest part of the hips/bottom" },
    { id: "thighCm", label: "Thigh", hint: "fullest part of one thigh" },
  ];
  const MEASURE_FIELDS = ["weightKg", ...MEASURE_SITES.map((x) => x.id)];
  const CM_PER_INCH = 2.54;
  const measureUnit = () => ctx.getSettings().measurementUnit === "inches" ? "inches" : "cm";
  const toDisplayLen = (cm) => cm == null ? null : measureUnit() === "inches" ? round(cm / CM_PER_INCH, 1) : round(cm, 1);
  const fromDisplayLen = (v) => v === "" || v == null || !Number.isFinite(+v) ? null
    : round(measureUnit() === "inches" ? +v * CM_PER_INCH : +v, 1);
  const fmtLen = (cm) => cm == null ? "–" : `${toDisplayLen(cm)} ${measureUnit() === "inches" ? "in" : "cm"}`;
  const fmtDeltaLen = (cm) => cm == null ? "" : `${cm > 0 ? "+" : ""}${toDisplayLen(cm)} ${measureUnit() === "inches" ? "in" : "cm"}`;
  function sanitizeMeasurement(raw) {
    if (!raw || typeof raw !== "object" || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date || "")) return null;
    const out = { date: raw.date };
    const ranges = { weightKg: [20, 400], neckCm: [15, 80], upperArmCm: [10, 80],
      chestCm: [40, 220], waistCm: [30, 250], hipsCm: [40, 250], thighCm: [20, 120] };
    let any = false;
    for (const f of MEASURE_FIELDS) {
      const v = raw[f];
      const [lo, hi] = ranges[f];
      out[f] = v != null && Number.isFinite(+v) && +v >= lo && +v <= hi ? round(+v, 1) : null;
      if (out[f] != null) any = true;
    }
    if (!any) return null;
    // Weight source: "manual" (typed in the app) or "health" (synced from
    // Apple HealthKit by a Muse copy). Legacy entries count as manual.
    out.weightSource = out.weightKg == null ? null
      : raw.weightSource === "health" ? "health" : "manual";
    return out;
  }
  function sanitizeMeasurements(raw) {
    if (!Array.isArray(raw)) return [];
    const byDate = new Map();
    for (const item of raw.slice(0, 520)) {
      const m = sanitizeMeasurement(item);
      if (m) byDate.set(m.date, m); // one entry per date; last wins
    }
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  }
  // Legacy: body values used to live on daily entries (carried forward).
  // Seed weekly entries from them, collapsing carried-forward repeats.
  function measurementsFromEntries() {
    const out = []; let lastKey = "";
    for (const key of [...ctx.getEntries().keys()].sort()) {
      const b = ctx.getEntries().get(key).body || {};
      const m = sanitizeMeasurement({ date: key, weightKg: b.weightKg,
        weightSource: b.weightSource, chestCm: b.chestCm,
        waistCm: b.waistCm, hipsCm: b.hipsCm, upperArmCm: b.armsCm, thighCm: b.thighsCm });
      if (!m) continue;
      const tuple = MEASURE_FIELDS.map((f) => m[f] ?? "").join("|");
      if (tuple === lastKey) continue;
      lastKey = tuple; out.push(m);
    }
    return out;
  }
  const latestMeasurement = () => ctx.getMeasurements().at(-1) || null;
  const prevMeasurement = () => ctx.getMeasurements().length > 1 ? ctx.getMeasurements().at(-2) : null;
  const waistHipRatio = (m) => m && m.waistCm && m.hipsCm ? round(m.waistCm / m.hipsCm, 2) : null;
  function measurementDue() {
    // Due on Sunday morning if nothing recorded in the last 7 days.
    const latest = latestMeasurement();
    const isSunday = new Date(`${todayKey()}T12:00:00`).getDay() === 0;
    const stale = !latest || latest.date < addDays(todayKey(), -6);
    return { isSunday, stale, due: isSunday && stale, latest };
  }
  function upsertMeasurement(m) {
    const clean = sanitizeMeasurement(m);
    if (!clean) return null;
    ctx.setMeasurements(sanitizeMeasurements([...ctx.getMeasurements().filter((x) => x.date !== clean.date), clean]));
    // Mirror into that day's body fields so summaries/weight trend stay in sync.
    const d = getDay(clean.date);
    d.body = { weightKg: clean.weightKg, weightSource: clean.weightSource,
               waistCm: clean.waistCm, hipsCm: clean.hipsCm,
               chestCm: clean.chestCm, armsCm: clean.upperArmCm, thighsCm: clean.thighCm };
    return clean;
  }
  function measurementDelta(field) {
    const cur = latestMeasurement(), prev = prevMeasurement();
    if (!cur || !prev || cur[field] == null || prev[field] == null) return null;
    return round(cur[field] - prev[field], 1);
  }
  const weightSourceLabel = (m) =>
    m?.weightSource === "health" ? "Apple Health" : "manual";
  // Apple HealthKit weight sync (Muse copies call this; Claude/browser copies
  // use manual entry). A manually entered weight for that date is NEVER
  // silently overwritten by a sync — the sync is skipped and reported.
  function applyHealthWeight(date, weightKg) {
    const existing = ctx.getMeasurements().find((m) => m.date === date);
    if (existing && existing.weightKg != null && existing.weightSource !== "health")
      return { applied: false, reason: "manual weight kept", date };
    const clean = upsertMeasurement({ ...(existing || {}), date, weightKg,
                                      weightSource: "health" });
    return clean ? { applied: true, date, weightKg: clean.weightKg }
                 : { applied: false, reason: "invalid weight", date };
  }
  // Manual weight entry (Today card / Body tab): keeps that day's tape values.
  function saveManualWeight(date, weightKg) {
    const existing = ctx.getMeasurements().find((m) => m.date === date);
    return upsertMeasurement({ ...(existing || {}), date, weightKg,
                               weightSource: "manual" });
  }
  function measurementsSummaryText() {
    if (!ctx.getMeasurements().length) return "No body measurements recorded yet.";
    const lines = ctx.getMeasurements().slice(-12).map((m) =>
      `${m.date}: weight ${m.weightKg ?? "–"} kg${m.weightKg != null ? ` (${weightSourceLabel(m)})` : ""}, ` +
      MEASURE_SITES.map((x) => `${x.label.toLowerCase()} ${m[x.id] ?? "–"} cm`).join(", ") +
      (waistHipRatio(m) ? `, waist-hip ratio ${waistHipRatio(m)}` : ""));
    return `Weekly body measurements (tape, cm):\n${lines.join("\n")}`;
  }
  // Buddy-summary measurements block. CONSENT RULE: only ever called when the
  // user has ticked "Include body measurements & weight in WhatsApp/email
  // summary" (settings.includeMeasurementsInSummary, default OFF). Latest entry
  // on/before the summary date, with change vs the previous entry.
  function measurementSummaryLine(key = ctx.getSelectedDate()) {
    const upto = ctx.getMeasurements().filter((m) => m.date <= key);
    const cur = upto.at(-1); if (!cur) return null;
    const prev = upto.length > 1 ? upto.at(-2) : null;
    const delta = (f, fmt) => prev && cur[f] != null && prev[f] != null && cur[f] !== prev[f]
      ? ` (${cur[f] > prev[f] ? "+" : ""}${fmt(round(cur[f] - prev[f], 1))} vs prev)` : "";
    const parts = [];
    if (cur.weightKg != null) parts.push(`Weight ${cur.weightKg} kg (${weightSourceLabel(cur)})${delta("weightKg", (v) => `${v} kg`)}`);
    for (const site of MEASURE_SITES)
      if (cur[site.id] != null)
        parts.push(`${site.label} ${fmtLen(cur[site.id])}${delta(site.id, (v) => fmtLen(Math.abs(v)).replace(/^/, v < 0 ? "-" : ""))}`);
    const whr = waistHipRatio(cur);
    if (whr) parts.push(`Waist-hip ratio ${whr}`);
    return parts.length ? `• Body measurements (${shortDate(cur.date)}): ${parts.join(" · ")}` : null;
  }


  // ---- Analyse > Body: visual weekly measurements
  function bodyDiagramSvg(m) {
    // Simple front silhouette with tape rings; tapping a ring edits that site.
    const rings = {
      neckCm:     { y: 62,  rx: 16, label: "Neck" },
      chestCm:    { y: 108, rx: 42, label: "Chest" },
      upperArmCm: { y: 118, rx: 13, cx: 52, label: "Upper arm" },
      waistCm:    { y: 150, rx: 36, label: "Waist" },
      hipsCm:     { y: 182, rx: 42, label: "Hips" },
      thighCm:    { y: 228, rx: 17, cx: 84, label: "Thigh" },
    };
    const ringSvg = Object.entries(rings).map(([id, r]) => {
      const cx = r.cx ?? 110;
      const val = m ? fmtLen(m[id]) : "–";
      return `<g class="tape-ring" data-measure-site="${id}" role="button" tabindex="0"
          aria-label="Edit ${r.label}, currently ${val}">
        <ellipse cx="${cx}" cy="${r.y}" rx="${r.rx}" ry="7" fill="none" stroke="#15803d" stroke-width="3"/>
        <title>${r.label}: ${val} — tap to edit</title></g>`;
    }).join("");
    return `<svg class="body-diagram" viewBox="0 0 220 330" role="img"
        aria-label="Body diagram with measurement tape lines">
      <circle cx="110" cy="34" r="22" fill="#f3e2cf" stroke="#94a39a"/>
      <path d="M92 54 Q110 46 128 54 L138 96 Q140 140 132 176 L128 210 L122 300 L104 300 L110 222 L116 300 L98 300 L92 210 L88 176 Q80 140 82 96 Z"
        fill="#dcefe2" stroke="#94a39a" stroke-width="1.5"/>
      <path d="M84 66 Q58 92 50 150 L44 196" fill="none" stroke="#c9a888" stroke-width="13" stroke-linecap="round"/>
      <path d="M136 66 Q162 92 170 150 L176 196" fill="none" stroke="#c9a888" stroke-width="13" stroke-linecap="round"/>
      <path d="M88 176 L132 176 L130 216 L90 216 Z" fill="#475569"/>
      ${ringSvg}
    </svg>`;
  }
  function trendSvg(field, label, unit, isLength = true) {
    const rows = ctx.getMeasurements().filter((m) => m[field] != null).slice(-26);
    if (rows.length < 2)
      return `<div class="trend-card"><h3>${esc(label)}</h3><p class="muted">Two weekly entries draw the trend.</p></div>`;
    const vals = rows.map((m) => isLength ? toDisplayLen(m[field]) : m[field]);
    const min = Math.min(...vals), max = Math.max(...vals);
    const pad = Math.max((max - min) * 0.25, isLength ? 0.5 : 0.5);
    const x = (i) => 8 + (i / (rows.length - 1)) * 284;
    const y = (v) => 78 - ((v - (min - pad)) / ((max + pad) - (min - pad))) * 62;
    const path = vals.map((v, i) => `${i ? "L" : "M"}${round(x(i), 1)},${round(y(v), 1)}`).join(" ");
    const dots = vals.map((v, i) => `<circle cx="${round(x(i), 1)}" cy="${round(y(v), 1)}" r="3" fill="#15803d"><title>${rows[i].date}: ${v} ${unit}</title></circle>`).join("");
    const delta = round(vals.at(-1) - vals[0], 1);
    return `<div class="trend-card"><h3>${esc(label)}</h3>
      <svg class="chart" viewBox="0 0 300 96" role="img" aria-label="${esc(label)} trend">
        <path d="${path}" fill="none" stroke="#15803d" stroke-width="2.5"/>${dots}
        <text x="8" y="94" font-size="10" fill="#5f6b64">${esc(shortDate(rows[0].date))} · ${vals[0]} ${unit}</text>
        <text x="292" y="94" font-size="10" text-anchor="end" fill="#5f6b64">${esc(shortDate(rows.at(-1).date))} · ${vals.at(-1)} ${unit}</text>
      </svg>
      <p class="muted">${delta > 0 ? "+" : ""}${delta} ${unit} since ${esc(shortDate(rows[0].date))}</p></div>`;
  }
  function renderBodyAnalysis() {
    const latest = latestMeasurement(), prev = prevMeasurement();
    const { due, stale } = measurementDue();
    const unit = measureUnit();
    const edit = ctx.getMeasurements().find((m) => m.date === measureEditDate) || null;
    const formDate = edit ? edit.date : todayKey();
    const fv = (f) => edit && edit[f] != null ? (f === "weightKg" ? edit[f] : toDisplayLen(edit[f])) : "";
    const chip = (field, isLength = true) => {
      const d = measurementDelta(field);
      if (d == null) return "";
      const text = isLength ? fmtDeltaLen(d) : `${d > 0 ? "+" : ""}${d} kg`;
      const cls = d === 0 ? "" : (field === "upperArmCm" || field === "chestCm" || field === "thighCm")
        ? (d > 0 ? "up-good" : "down") : (d < 0 ? "down-good" : "up");
      return `<span class="delta-chip ${cls}" title="vs previous entry">${esc(text)}</span>`;
    };
    const rows = MEASURE_SITES.map((site) => `
      <button type="button" class="measure-row" data-measure-site="${site.id}">
        <span class="measure-name">${esc(site.label)}<span class="muted small-text"> · ${esc(site.hint)}</span></span>
        <span class="measure-val">${latest ? fmtLen(latest[site.id]) : "–"} ${chip(site.id)}</span>
      </button>`).join("");
    const whr = waistHipRatio(latest), whrPrev = waistHipRatio(prev);
    const history = [...ctx.getMeasurements()].reverse().slice(0, 26).map((m) => `<tr>
        <td><button type="button" class="link-btn" data-measure-edit="${m.date}">${esc(shortDate(m.date))}</button></td>
        <td title="${m.weightKg != null ? weightSourceLabel(m) : ""}">${m.weightKg ?? "–"}${m.weightKg != null ? `<span class="muted small-text"> ${m.weightSource === "health" ? "♥" : "✎"}</span>` : ""}</td>${MEASURE_SITES.map((x) => `<td>${m[x.id] == null ? "–" : toDisplayLen(m[x.id])}</td>`).join("")}
        <td>${waistHipRatio(m) ?? "–"}</td></tr>`).join("");
    return `
    <p class="analysis-range">Weekly weight &amp; tape measurements · Sunday mornings</p>
    ${due || (stale && latest) ? `<div class="card sunday-card"><h2>📏 ${due ? "Sunday check-in" : "Measurements due"}</h2>
      <p>${latest ? `Last recorded ${esc(shortDate(latest.date))}.` : "Nothing recorded yet."}
      Weigh yourself, then tape each site. Use a soft tape: snug on the skin, not tight.</p></div>` : ""}
    <div class="card">
      <div class="measure-head"><h2>${latest ? `Latest · ${esc(shortDate(latest.date))}` : "Body measurements"}</h2>
        <div class="unit-toggle" role="group" aria-label="Measurement unit">
          <button type="button" data-measure-unit="cm" class="${unit === "cm" ? "active" : ""}">cm</button>
          <button type="button" data-measure-unit="inches" class="${unit === "inches" ? "active" : ""}">inches</button>
        </div></div>
      <p class="muted">Use a soft tape: snug on the skin, not tight. Tap a measurement (or a tape ring) to change it.
      Weight can be typed in manually here (or on Today); in Muse it can also sync from Apple Health —
      a manual weight is never overwritten by a sync. ♥ = Apple Health, ✎ = manual.</p>
      <div class="body-layout">
        ${bodyDiagramSvg(latest)}
        <div class="measure-list">
          <button type="button" class="measure-row" data-measure-site="weightKg">
            <span class="measure-name">Weight</span>
            <span class="measure-val">${latest?.weightKg != null ? `${latest.weightKg} kg <span class="muted small-text">(${weightSourceLabel(latest)})</span>` : "–"} ${chip("weightKg", false)}</span>
          </button>
          ${rows}
          <div class="measure-row static"><span class="measure-name">Waist-hip ratio</span>
            <span class="measure-val">${whr ?? "–"}${whr != null && whrPrev != null
              ? ` <span class="delta-chip">${round(whr - whrPrev, 2) > 0 ? "+" : ""}${round(whr - whrPrev, 2)}</span>` : ""}</span></div>
          ${goals().targetWeightKg != null && latest?.weightKg != null
            ? `<p class="muted">${round(Math.abs(latest.weightKg - goals().targetWeightKg), 1)} kg ${latest.weightKg > goals().targetWeightKg ? "above" : "below"} your ${goals().targetWeightKg} kg target.</p>` : ""}
        </div>
      </div>
    </div>
    <div class="card"><h2>${edit ? `Edit ${esc(shortDate(edit.date))}` : "Add this week's measurements"}</h2>
      <label>Date <input id="measureDate" type="date" value="${formDate}" max="${todayKey()}"></label>
      <div class="grid2">
        <label>Weight (kg, manual entry) <input id="measure-weightKg" type="number" min="20" max="400" step="0.1" value="${fv("weightKg")}" placeholder="kg"></label>
        ${MEASURE_SITES.map((x) => `<label>${esc(x.label)} (${unit === "inches" ? "in" : "cm"})
          <input id="measure-${x.id}" type="number" min="0" step="0.1" value="${fv(x.id)}" placeholder="${unit === "inches" ? "inches" : "cm"}"></label>`).join("")}
      </div>
      <div class="btn-row">
        <button type="button" class="btn primary" id="measureSave">${edit ? "Save changes" : "Save measurements"}</button>
        ${edit ? `<button type="button" class="btn" id="measureCancel">Cancel edit</button>
                 <button type="button" class="btn danger-btn" id="measureDelete">Delete entry</button>` : ""}
      </div>
      <p class="muted" id="measureMessage" role="status"></p>
      ${analyseButton("body", "measurements")}
    </div>
    <div class="card"><h2>Trends</h2>
      <div class="trend-grid">
        ${trendSvg("weightKg", "Weight", "kg", false)}
        ${MEASURE_SITES.map((x) => trendSvg(x.id, x.label, unit === "inches" ? "in" : "cm")).join("")}
      </div>
    </div>
    <div class="card"><h2>History</h2>
      ${ctx.getMeasurements().length ? `<div class="table-wrap"><table>
        <tr><th>Date</th><th>kg</th>${MEASURE_SITES.map((x) => `<th>${esc(x.label)}</th>`).join("")}<th>W/H</th></tr>
        ${history}</table></div>
        <p class="muted">Lengths in ${unit === "inches" ? "inches" : "cm"}. Tap a date to edit that entry.</p>`
        : '<p class="muted">Your weekly entries will build a history here.</p>'}
    </div>`;
  }
  function bindBodyAnalysis(root) {
    root.querySelectorAll("[data-measure-unit]").forEach((b) => {
      b.onclick = async () => { ctx.getSettings().measurementUnit = b.dataset.measureUnit; await persist(); renderDashboard(); };
    });
    root.querySelectorAll("[data-measure-site]").forEach((el) => {
      const focus = () => {
        const input = $(`measure-${el.dataset.measureSite}`);
        if (input) { input.scrollIntoView({ behavior: "smooth", block: "center" }); input.focus(); input.select?.(); }
      };
      el.onclick = focus;
      el.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); focus(); } };
    });
    root.querySelectorAll("[data-measure-edit]").forEach((b) => {
      b.onclick = () => { measureEditDate = b.dataset.measureEdit; renderDashboard(); };
    });
    const save = $("measureSave");
    if (save) save.onclick = async () => {
      const date = $("measureDate").value;
      if (!date || date > todayKey()) { $("measureMessage").textContent = "Pick a date up to today."; return; }
      const m = { date, weightKg: $("measure-weightKg").value === "" ? null : +$("measure-weightKg").value,
                  weightSource: "manual" };
      for (const x of MEASURE_SITES) m[x.id] = fromDisplayLen($(`measure-${x.id}`).value);
      if (!upsertMeasurement(m)) { $("measureMessage").textContent = "Enter at least one plausible value."; return; }
      measureEditDate = null;
      await persist(); renderAll();
    };
    const cancel = $("measureCancel");
    if (cancel) cancel.onclick = () => { measureEditDate = null; renderDashboard(); };
    const del = $("measureDelete");
    if (del) del.onclick = async () => {
      if (!confirm(`Delete measurements for ${prettyDate(measureEditDate)}?`)) return;
      ctx.setMeasurements(ctx.getMeasurements().filter((m) => m.date !== measureEditDate));
      measureEditDate = null;
      await persist(); renderAll();
    };
  }


  return {
    sanitizeMeasurement, sanitizeMeasurements, measurementsFromEntries,
    latestMeasurement, prevMeasurement, waistHipRatio, measurementDue,
    upsertMeasurement, measurementDelta, measurementsSummaryText,
    measurementSummaryLine, renderBodyAnalysis, bindBodyAnalysis,
    fmtLen, weightSourceLabel, applyHealthWeight, saveManualWeight,
    // Erase-all: forget any in-progress measurement edit.
    reset() { measureEditDate = null; },
  };
}
