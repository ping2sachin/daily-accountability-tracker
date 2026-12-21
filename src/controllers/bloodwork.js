// Lab reports controller: the dedicated top-level Lab dashboard tab.
// Overview cards, marker dashboard (latest value vs the range commonly
// printed on lab reports, out-of-range flags, trend across reports),
// supplement intake vs related markers, suggested next panel, add-report
// (photo/PDF placeholder + manual entry) and history.
// PRIVATE: lab reports are never included in the buddy summary, CSV, AI
// prompts or photo shares. Record-keeping/reminders only — no diagnosis,
// no dosing advice; flagged values say "discuss with your doctor" and
// defer to the lab's own reference range on the user's report.
import { BLOOD_MARKERS, BLOOD_WORK_INTERVALS, SUPPLEMENT_MARKERS, latestMarkers, markerFlag, markerTrend, nextTestDue, referenceRangeText, suggestedPanel } from "../models/bloodwork.js";
import { allSupplements } from "../models/supplements.js";
export function createBloodWorkController(ctx) {
  const { $, changed, esc, persist, prettyDate, round, todayKey } = ctx;

  // Supplements logged in the most recent 30 logged days, with how often.
  function recentSupplementUsage() {
    const byId = new Map();
    for (const key of [...ctx.state.entries.keys()].sort().slice(-30))
      for (const e of ctx.state.entries.get(key).supplementLog || []) {
        const row = byId.get(e.id) || { id: e.id, name: e.name || e.id, days: 0, lastDate: key };
        row.days += 1; row.lastDate = key; if (e.name) row.name = e.name;
        byId.set(e.id, row);
      }
    return [...byId.values()].sort((a, b) => b.days - a.days);
  }
  function recentSupplementIds() {
    return recentSupplementUsage().map((s) => s.id);
  }

  // Markers to show next to a supplement: the curated map first, else
  // derived from the supplement's counted nutrients (covers custom ones).
  const NUTRIENT_MARKERS = { vitD: "vitaminD", b12: "b12", iron: "ferritin",
    calcium: "calcium", magnesium: "magnesium", zinc: "zinc" };
  function relatedMarkerIds(supplementId) {
    if (SUPPLEMENT_MARKERS[supplementId]) return SUPPLEMENT_MARKERS[supplementId];
    const def = allSupplements(ctx.state.settings).find((s) => s.id === supplementId);
    if (!def) return [];
    return [...new Set(Object.keys(def.nutrients || {})
      .map((k) => NUTRIENT_MARKERS[k]).filter(Boolean))];
  }

  // Tiny inline trend sparkline (values only; dated series text sits below).
  function sparklineSvg(series) {
    if (series.length < 2) return "";
    const vals = series.map((p) => p.value);
    const min = Math.min(...vals), max = Math.max(...vals);
    const span = max - min || 1;
    const x = (i) => round(4 + (i / (series.length - 1)) * 92, 1);
    const y = (v) => round(26 - ((v - min) / span) * 22, 1);
    const points = series.map((p, i) => `${x(i)},${y(p.value)}`).join(" ");
    const dots = series.map((p, i) =>
      `<circle cx="${x(i)}" cy="${y(p.value)}" r="2.2" fill="#166534"></circle>`).join("");
    return `<svg class="lab-spark" viewBox="0 0 100 30" role="img" aria-label="Trend across ${series.length} reports"><polyline points="${points}" fill="none" stroke="#166534" stroke-width="2"></polyline>${dots}</svg>`;
  }

  function markerCard(marker, latest) {
    const entry = latest[marker.id];
    const trend = markerTrend(ctx.state.bloodWork, marker.id);
    const flag = entry ? markerFlag(marker, entry.value) : null;
    const delta = trend.delta == null ? ""
      : `<span class="lab-delta">${trend.direction === "up" ? "▲" : trend.direction === "down" ? "▼" : "→"} ${trend.delta > 0 ? "+" : ""}${round(trend.delta, 2)} ${esc(marker.unit)} vs ${esc(prettyDate(trend.previous.date))}</span>`;
    const seriesText = trend.series.length > 1
      ? `<p class="muted small-text lab-series">${trend.series.slice(-6)
          .map((p) => `${esc(p.date)}: ${round(p.value, 2)}`).join(" · ")}</p>`
      : "";
    return `<div class="lab-marker${flag ? " flagged" : ""}${entry ? "" : " unrecorded"}">
      <div class="lab-marker-head"><strong>${esc(marker.label)}</strong>
      ${flag ? `<span class="tag blood-flag">${flag} vs common lab range</span>` : ""}</div>
      ${entry
        ? `<p class="lab-value">${round(entry.value, 2)} <span class="lab-unit">${esc(marker.unit)}</span></p>
           <p class="muted small-text">${esc(prettyDate(entry.date))} · common range ${esc(referenceRangeText(marker))}</p>
           ${sparklineSvg(trend.series)}${delta}${seriesText}
           ${flag ? '<p class="muted small-text">Outside the range commonly printed on lab reports — discuss with your doctor. Your lab\'s own range wins.</p>' : ""}`
        : `<p class="muted">Not recorded yet</p>
           <p class="muted small-text">Common range ${esc(referenceRangeText(marker))}</p>`}
    </div>`;
  }

  function supplementVsMarkers(latest) {
    const usage = recentSupplementUsage();
    if (!usage.length)
      return '<p class="muted">No supplements logged in your recent days. Tick what you take on the Today tab and this section will line it up against the related lab markers, so you can review levels with your doctor.</p>';
    const byId = new Map(BLOOD_MARKERS.map((m) => [m.id, m]));
    return usage.map((s) => {
      const ids = relatedMarkerIds(s.id);
      const markers = ids.map((id) => {
        const m = byId.get(id); const entry = latest[id];
        if (!m) return "";
        const flag = entry ? markerFlag(m, entry.value) : null;
        return `<li>${esc(m.label)}: ${entry
          ? `<strong>${round(entry.value, 2)} ${esc(m.unit)}</strong> (${esc(entry.date)})${flag ? ` <span class="tag blood-flag">${flag} vs common lab range</span>` : ""}`
          : '<span class="muted">not recorded</span>'}</li>`;
      }).join("");
      return `<div class="lab-supp-row">
        <p><strong>${esc(s.name)}</strong> <span class="muted small-text">logged ${s.days} day${s.days === 1 ? "" : "s"} in your last 30 logged days · last ${esc(prettyDate(s.lastDate))}</span></p>
        ${markers ? `<ul class="insight-list">${markers}</ul>`
          : '<p class="muted small-text">No directly related marker in the tracked panel.</p>'}
      </div>`;
    }).join("") + '<p class="muted small-text">Side-by-side record-keeping only — this does not show that a supplement changed a value, and there is no dosing advice here. Review levels and supplements with your doctor.</p>';
  }

  function renderLabDashboard() {
    const bw = ctx.state.bloodWork;
    const due = nextTestDue(bw, todayKey());
    const latest = latestMarkers(bw);
    const panel = suggestedPanel(bw, recentSupplementIds());
    const recorded = BLOOD_MARKERS.filter((m) => latest[m.id]);
    const flagged = recorded.filter((m) => markerFlag(m, latest[m.id].value));
    // Flagged markers first, then recorded, then not-yet-recorded.
    const ordered = [...flagged,
      ...recorded.filter((m) => !flagged.includes(m)),
      ...BLOOD_MARKERS.filter((m) => !latest[m.id])];
    const dueText = due.status === "none"
      ? "No lab report recorded yet. Have you had recent blood work? Add it below — even just the date and a few markers."
      : due.status === "overdue"
        ? `Next test was due around ${prettyDate(due.dueDate)} (last report ${prettyDate(due.lastDate)}).`
        : due.status === "due-soon"
          ? `Next test due around ${prettyDate(due.dueDate)} (last report ${prettyDate(due.lastDate)}).`
          : `Last report ${prettyDate(due.lastDate)} · next test due around ${prettyDate(due.dueDate)}.`;
    const history = [...bw.reports].reverse().map((r) => {
      const vals = BLOOD_MARKERS.filter((m) => r.markers[m.id] != null)
        .map((m) => `${esc(m.label)} ${round(r.markers[m.id], 2)} ${esc(m.unit)}`).join(" · ");
      return `<div class="dish-row"><span class="name">${esc(prettyDate(r.date))}</span>
        <span class="muted small-text">${vals || "no markers"}${r.attachmentName ? ` · 📎 ${esc(r.attachmentName)}` : ""}${r.note ? ` · ${esc(r.note)}` : ""}</span>
        <button type="button" class="btn small ghost" data-blood-delete="${esc(r.id)}">Delete</button></div>`;
    }).join("");
    return `
    <div class="lab-overview">
      <div class="lab-stat"><strong>${due.lastDate ? esc(prettyDate(due.lastDate)) : "—"}</strong><span>Latest report${bw.reports.length ? ` · ${bw.reports.length} on file` : ""}</span></div>
      <div class="lab-stat"><strong>${recorded.length}/${BLOOD_MARKERS.length}</strong><span>Markers recorded</span></div>
      <div class="lab-stat${flagged.length ? " flagged" : ""}"><strong>${flagged.length}</strong><span>Outside common range</span></div>
      <div class="lab-stat"><strong>${due.dueDate ? esc(prettyDate(due.dueDate)) : "—"}</strong><span>Next test due${due.status === "overdue" ? " · overdue" : due.status === "due-soon" ? " · due soon" : ""}</span></div>
    </div>
    <div class="card"><h2>🧪 Lab reports</h2>
      <p>${esc(dueText)}</p>
      <p class="muted">Private to you: lab reports stay in your own Claude, Muse or browser and are
      <strong>never sent to your buddy</strong> or included in summaries, CSV or AI prompts. This is
      record-keeping and reminders only, not medical advice or diagnosis — always go by the
      reference range printed on your lab report and discuss results with your doctor.</p>
      <label>Remind me to retest every
        <select id="bloodInterval">
          ${BLOOD_WORK_INTERVALS.map((m) => `<option value="${m}" ${bw.intervalMonths === m ? "selected" : ""}>${m} months</option>`).join("")}
        </select>
      </label>
    </div>
    <div class="card"><h2>Marker dashboard</h2>
      <div class="lab-grid">${ordered.map((m) => markerCard(m, latest)).join("")}</div>
      <p class="muted small-text">Latest value per marker across all reports, with its trend when a
      marker was measured more than once. Flags and ranges compare against ranges commonly
      printed on lab reports; your lab's own range wins.</p>
    </div>
    <div class="card"><h2>Supplements vs markers</h2>
      ${supplementVsMarkers(latest)}
    </div>
    <div class="card"><h2>Suggested next panel</h2>
      ${panel.length ? `<ul class="insight-list">${panel.map((p) =>
        `<li><strong>${esc(p.panel)}</strong> — ${esc(p.reason)}.</li>`).join("")}</ul>`
        : '<p class="muted">Nothing flagged and no related supplements logged — ask your doctor what routine panel fits you.</p>'}
      <p class="muted small-text">A starting point for a conversation with your doctor, not a prescription for tests.</p>
    </div>
    <div class="card"><h2>Add a report</h2>
      <label>Report date <input id="bloodDate" type="date" max="${todayKey()}" value="${todayKey()}"></label>
      <label>Report photo / PDF (optional)
        <input id="bloodFile" type="file" accept="image/*,application/pdf">
      </label>
      <p class="muted small-text">In this copy only the file name is kept as a placeholder — type the
      marker values below. In a Muse copy, Muse can read the uploaded report and fill these in for
      you to confirm; the file stays in your own sandbox either way.</p>
      <div class="grid2">
        ${BLOOD_MARKERS.map((m) => `<label>${esc(m.label)} (${esc(m.unit)})
          <input type="number" min="0" step="any" inputmode="decimal" data-blood-marker="${m.id}" placeholder="—"></label>`).join("")}
      </div>
      <label>Note (optional) <input id="bloodNote" type="text" placeholder="e.g. lab name, fasting"></label>
      <button id="bloodSave" class="btn primary big" type="button">Save report</button>
      <p id="bloodMessage" class="muted" role="status"></p>
    </div>
    <div class="card"><h2>History</h2>
      ${history || '<p class="muted">No reports yet.</p>'}
    </div>`;
  }

  // Render into the Lab tab root and bind. Called when the Lab tab opens
  // and after save/delete/interval changes (not on every renderAll, so a
  // half-typed report form is never wiped by an unrelated refresh).
  function renderLab() {
    const root = $("labRoot"); if (!root) return;
    root.innerHTML = renderLabDashboard();
    bindLabDashboard(root);
  }

  function bindLabDashboard(root) {
    const interval = root.querySelector("#bloodInterval");
    if (interval) interval.onchange = async () => {
      ctx.state.bloodWork.intervalMonths = +interval.value;
      try { await persist(); } catch { /* applies this session */ }
      changed(); renderLab();
    };
    const save = root.querySelector("#bloodSave");
    if (save) save.onclick = async () => {
      const date = root.querySelector("#bloodDate").value;
      const msg = root.querySelector("#bloodMessage");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayKey()) {
        msg.textContent = "Pick the report date (not in the future)."; return;
      }
      const markers = {};
      root.querySelectorAll("[data-blood-marker]").forEach((input) => {
        if (input.value !== "" && Number.isFinite(+input.value) && +input.value >= 0)
          markers[input.dataset.bloodMarker] = +input.value;
      });
      const file = root.querySelector("#bloodFile").files?.[0];
      if (!Object.keys(markers).length && !file) {
        msg.textContent = "Enter at least one marker value, or attach the report file."; return;
      }
      ctx.state.bloodWork.reports.push({
        id: `${date}-${Date.now()}`,
        date, markers,
        note: root.querySelector("#bloodNote").value.trim().slice(0, 500),
        attachmentName: file ? file.name.slice(0, 120) : "",
      });
      ctx.state.bloodWork.reports.sort((a, b) => a.date.localeCompare(b.date));
      ctx.state.bloodWork.snoozedUntil = null;
      try { await persist(); } catch { /* kept for the session */ }
      changed(); renderLab();
    };
    root.querySelectorAll("[data-blood-delete]").forEach((b) => {
      b.onclick = async () => {
        if (!confirm("Delete this lab report?")) return;
        ctx.state.bloodWork.reports =
          ctx.state.bloodWork.reports.filter((r) => r.id !== b.dataset.bloodDelete);
        try { await persist(); } catch { /* kept for the session */ }
        changed(); renderLab();
      };
    });
  }

  // Back-compat aliases: older copies/hosts may still call the Analyse-era
  // names; they now render/bind the Lab dashboard.
  return { renderLab, renderLabDashboard, bindLabDashboard,
           renderBloodAnalysis: renderLabDashboard, bindBloodAnalysis: bindLabDashboard,
           recentSupplementIds, recentSupplementUsage };
}
