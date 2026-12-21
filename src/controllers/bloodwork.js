// Blood-work controller: Analyse -> Blood tab. Manual marker entry, upload
// photo/PDF placeholder, history, next-test due + suggested panel.
// PRIVATE: blood work is never included in the buddy summary, exports to the
// buddy, or photo shares. Record-keeping/reminders only — no diagnosis;
// flagged values say "discuss with your doctor" and defer to the lab's own
// reference range on the user's report.
import { BLOOD_MARKERS, BLOOD_WORK_INTERVALS, latestMarkers, markerFlag, nextTestDue, suggestedPanel } from "../models/bloodwork.js";
export function createBloodWorkController(ctx) {
  const { changed, esc, persist, prettyDate, renderDashboard, round, todayKey } = ctx;

  function recentSupplementIds() {
    const ids = new Set();
    for (const key of [...ctx.state.entries.keys()].sort().slice(-30))
      for (const e of ctx.state.entries.get(key).supplementLog || []) ids.add(e.id);
    return [...ids];
  }

  function renderBloodAnalysis() {
    const bw = ctx.state.bloodWork;
    const due = nextTestDue(bw, todayKey());
    const latest = latestMarkers(bw);
    const panel = suggestedPanel(bw, recentSupplementIds());
    const dueText = due.status === "none"
      ? "No blood-work report recorded yet. Have you had recent blood work? Add it below — even just the date and a few markers."
      : due.status === "overdue"
        ? `Next test was due around ${prettyDate(due.dueDate)} (last report ${prettyDate(due.lastDate)}).`
        : due.status === "due-soon"
          ? `Next test due around ${prettyDate(due.dueDate)} (last report ${prettyDate(due.lastDate)}).`
          : `Last report ${prettyDate(due.lastDate)} · next test due around ${prettyDate(due.dueDate)}.`;
    const markerRows = BLOOD_MARKERS.map((m) => {
      const entry = latest[m.id];
      const flag = entry ? markerFlag(m, entry.value) : null;
      return `<div class="dish-row"><span class="name">${esc(m.label)}</span>
        <span>${entry ? `${round(entry.value, 2)} ${esc(m.unit)} <span class="muted small-text">(${esc(entry.date)})</span>` : '<span class="muted">not recorded</span>'}
        ${flag ? `<span class="tag blood-flag">${flag} vs common lab range — discuss with your doctor</span>` : ""}</span></div>`;
    }).join("");
    const history = [...bw.reports].reverse().map((r) => {
      const vals = BLOOD_MARKERS.filter((m) => r.markers[m.id] != null)
        .map((m) => `${esc(m.label)} ${round(r.markers[m.id], 2)} ${esc(m.unit)}`).join(" · ");
      return `<div class="dish-row"><span class="name">${esc(prettyDate(r.date))}</span>
        <span class="muted small-text">${vals || "no markers"}${r.attachmentName ? ` · 📎 ${esc(r.attachmentName)}` : ""}${r.note ? ` · ${esc(r.note)}` : ""}</span>
        <button type="button" class="btn small ghost" data-blood-delete="${esc(r.id)}">Delete</button></div>`;
    }).join("");
    return `
    <p class="analysis-range">Blood work · private</p>
    <div class="card"><h2>🩸 Blood work</h2>
      <p>${esc(dueText)}</p>
      <p class="muted">Private to you: blood work stays in your own Claude, Muse or browser and is
      <strong>never sent to your buddy</strong> or included in summaries. This is record-keeping and
      reminders only, not medical advice or diagnosis — always go by the reference range printed on
      your lab report and discuss results with your doctor.</p>
      <label>Remind me to retest every
        <select id="bloodInterval">
          ${BLOOD_WORK_INTERVALS.map((m) => `<option value="${m}" ${bw.intervalMonths === m ? "selected" : ""}>${m} months</option>`).join("")}
        </select>
      </label>
    </div>
    <div class="card"><h2>Latest markers</h2>${markerRows}
      <p class="muted small-text">Flags compare against ranges commonly printed on lab reports; your lab's own range wins.</p>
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

  function bindBloodAnalysis(root) {
    const interval = root.querySelector("#bloodInterval");
    if (interval) interval.onchange = async () => {
      ctx.state.bloodWork.intervalMonths = +interval.value;
      try { await persist(); } catch { /* applies this session */ }
      renderDashboard();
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
      changed();
    };
    root.querySelectorAll("[data-blood-delete]").forEach((b) => {
      b.onclick = async () => {
        if (!confirm("Delete this blood-work report?")) return;
        ctx.state.bloodWork.reports =
          ctx.state.bloodWork.reports.filter((r) => r.id !== b.dataset.bloodDelete);
        try { await persist(); } catch { /* kept for the session */ }
        changed();
      };
    });
  }

  return { renderBloodAnalysis, bindBloodAnalysis, recentSupplementIds };
}
