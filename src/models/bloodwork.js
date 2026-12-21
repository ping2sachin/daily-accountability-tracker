// Blood-work model (generic) for the top-level Lab reports dashboard:
// manual marker entry, reference ranges, trends, next-test due dates and a
// suggested next panel. PRIVATE health data: stored only in the user's own
// sandbox/browser, NEVER included in the buddy summary or any share.
// This is record-keeping and reminders only — no diagnosis, no interpretation
// beyond "outside the range commonly printed on lab reports; discuss with
// your doctor". Always defer to the reference range on the user's own report.
export const BLOOD_MARKERS = [
  { id: "vitaminD", label: "Vitamin D (25-OH)", unit: "ng/mL", lowBelow: 20, panel: "Vitamin D (25-OH)" },
  { id: "b12", label: "Vitamin B12", unit: "pg/mL", lowBelow: 200, panel: "Vitamin B12" },
  { id: "ferritin", label: "Ferritin", unit: "ng/mL", lowBelow: 15, panel: "Ferritin + CBC" },
  { id: "iron", label: "Serum iron", unit: "mcg/dL", lowBelow: 60, panel: "Iron studies (iron, TIBC, ferritin)" },
  { id: "calcium", label: "Calcium (total)", unit: "mg/dL", lowBelow: 8.5, highAbove: 10.5, panel: "Calcium (+ vitamin D, PTH if doctor advises)" },
  { id: "hba1c", label: "HbA1c", unit: "%", highAbove: 5.7, panel: "HbA1c + fasting glucose" },
  { id: "totalCholesterol", label: "Total cholesterol", unit: "mg/dL", highAbove: 200, panel: "Lipid profile" },
  { id: "ldl", label: "LDL cholesterol", unit: "mg/dL", highAbove: 130, panel: "Lipid profile" },
  { id: "hdl", label: "HDL cholesterol", unit: "mg/dL", lowBelow: 40, panel: "Lipid profile" },
  { id: "triglycerides", label: "Triglycerides", unit: "mg/dL", highAbove: 150, panel: "Lipid profile" },
  { id: "tsh", label: "TSH", unit: "mIU/L", lowBelow: 0.4, highAbove: 4.5, panel: "TSH (+ free T4 if doctor advises)" },
  { id: "magnesium", label: "Magnesium (serum)", unit: "mg/dL", lowBelow: 1.7, panel: "Magnesium" },
  { id: "zinc", label: "Zinc (serum)", unit: "mcg/dL", lowBelow: 70, panel: "Zinc" },
];
const MARKER_IDS = new Set(BLOOD_MARKERS.map((m) => m.id));
export const BLOOD_WORK_INTERVALS = [3, 6, 12]; // months between tests, user-configurable

export function emptyBloodWork() {
  return { reports: [], intervalMonths: 6, snoozedUntil: null, suggestions: null }; // suggestions: dated cache from supplement-suggestions.js
}

// reports: [{ id, date: "YYYY-MM-DD", markers: { markerId: value }, note,
//             attachmentName }] — attachmentName is only the file name of an
// uploaded photo/PDF placeholder; file contents are never stored in the
// reference build (a Muse copy may keep the file in the user's sandbox).
export function sanitizeBloodWork(raw) {
  const out = emptyBloodWork();
  if (!raw || typeof raw !== "object") return out;
  if (BLOOD_WORK_INTERVALS.includes(+raw.intervalMonths)) out.intervalMonths = +raw.intervalMonths;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw.snoozedUntil ?? "")) out.snoozedUntil = raw.snoozedUntil;
  // Dated suggestion cache rides along; fully sanitised by
  // sanitizeSupplementSuggestions at load/import (storage/settings).
  if (raw.suggestions && typeof raw.suggestions === "object") out.suggestions = raw.suggestions;
  if (Array.isArray(raw.reports)) {
    for (const r of raw.reports.slice(0, 100)) {
      if (!r || typeof r !== "object" || !/^\d{4}-\d{2}-\d{2}$/.test(r.date ?? "")) continue;
      const markers = {};
      if (r.markers && typeof r.markers === "object")
        for (const [k, v] of Object.entries(r.markers))
          if (MARKER_IDS.has(k) && v != null && v !== "" && Number.isFinite(+v) && +v >= 0)
            markers[k] = +v;
      out.reports.push({
        id: String(r.id ?? r.date).slice(0, 40),
        date: r.date, markers,
        note: String(r.note ?? "").slice(0, 500),
        attachmentName: String(r.attachmentName ?? "").slice(0, 120),
      });
    }
    out.reports.sort((a, b) => a.date.localeCompare(b.date));
  }
  return out;
}

export function latestReport(bloodWork) {
  const reports = bloodWork?.reports || [];
  return reports.length ? reports[reports.length - 1] : null;
}

// Most recent value per marker across all reports (markers may be split
// across reports done on different dates).
export function latestMarkers(bloodWork) {
  const out = {};
  for (const r of bloodWork?.reports || [])
    for (const [k, v] of Object.entries(r.markers)) out[k] = { value: v, date: r.date };
  return out;
}

function addMonths(key, months) {
  const d = new Date(`${key}T12:00:00`);
  d.setMonth(d.getMonth() + months);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Next test due = latest report date + interval. status: "none" (never
// tested / nothing recorded), "ok", "due-soon" (within 30 days), "overdue".
export function nextTestDue(bloodWork, today) {
  const latest = latestReport(bloodWork);
  if (!latest) return { status: "none", dueDate: null, lastDate: null };
  const dueDate = addMonths(latest.date, bloodWork.intervalMonths || 6);
  const soon = addMonths(today, 1);
  const status = dueDate < today ? "overdue" : dueDate <= soon ? "due-soon" : "ok";
  return { status, dueDate, lastDate: latest.date };
}

// "low" | "high" | null vs the range commonly printed on lab reports.
// Framing only — the user's own lab range and doctor decide what it means.
export function markerFlag(marker, value) {
  if (value == null) return null;
  if (marker.lowBelow != null && value < marker.lowBelow) return "low";
  if (marker.highAbove != null && value > marker.highAbove) return "high";
  return null;
}

// Common reference-range text derived from lowBelow/highAbove, e.g.
// "8.5-10.5 mg/dL", "≥ 20 ng/mL", "≤ 5.7 %". This is the range commonly
// printed on lab reports only — the range on the user's own report wins.
export function referenceRangeText(marker) {
  if (!marker) return "";
  const { lowBelow, highAbove, unit } = marker;
  if (lowBelow != null && highAbove != null) return `${lowBelow}-${highAbove} ${unit}`;
  if (lowBelow != null) return `≥ ${lowBelow} ${unit}`;
  if (highAbove != null) return `≤ ${highAbove} ${unit}`;
  return unit || "";
}

// Every recorded value for one marker across reports, oldest first:
// [{ date, value }]. Reports are stored sorted, but sort defensively so
// trends stay correct even for hand-edited/imported data.
export function markerSeries(bloodWork, markerId) {
  const out = [];
  for (const r of bloodWork?.reports || [])
    if (r.markers && r.markers[markerId] != null)
      out.push({ date: r.date, value: r.markers[markerId] });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// Trend summary for one marker: full series plus latest vs previous.
// direction is purely descriptive ("up" | "down" | "flat" | null) —
// whether a change is good or bad is for the user's doctor, not the app.
export function markerTrend(bloodWork, markerId) {
  const series = markerSeries(bloodWork, markerId);
  const latest = series.length ? series[series.length - 1] : null;
  const previous = series.length > 1 ? series[series.length - 2] : null;
  const delta = latest && previous ? latest.value - previous.value : null;
  return {
    series, latest, previous, delta,
    direction: delta == null ? null : delta > 0 ? "up" : delta < 0 ? "down" : "flat",
  };
}

// Supplement id -> lab markers commonly reviewed alongside it. Used by the
// Lab dashboard's supplement-vs-marker view and the suggested panel below.
// Record-keeping only: no dosing advice, no claim a supplement moved a value.
export const SUPPLEMENT_MARKERS = {
  "vitamin-d3": ["vitaminD", "calcium"],
  "vitamin-d3-k2": ["vitaminD", "calcium"],
  "vitamin-b12": ["b12"],
  iron: ["ferritin", "iron"],
  calcium: ["calcium", "vitaminD"],
  zinc: ["zinc"],
  magnesium: ["magnesium"],
  "omega-3": ["totalCholesterol", "ldl", "hdl", "triglycerides"],
  multivitamin: ["vitaminD", "b12", "ferritin"],
};

// Suggested panel for the next test: recheck markers that were flagged,
// markers tied to supplements the user takes (so effect can be reviewed with
// a doctor), plus a small baseline if nothing is recorded yet.
const SUPPLEMENT_PANEL = {
  "vitamin-d3": ["Vitamin D (25-OH)", "Calcium"],
  "vitamin-d3-k2": ["Vitamin D (25-OH)", "Calcium"],
  "vitamin-b12": ["Vitamin B12"],
  iron: ["Ferritin + CBC", "Iron studies (iron, TIBC, ferritin)"],
  calcium: ["Calcium"],
  zinc: ["Zinc"],
  magnesium: ["Magnesium"],
  "omega-3": ["Lipid profile"],
  multivitamin: ["Vitamin D (25-OH)", "Vitamin B12"],
};
export function suggestedPanel(bloodWork, supplementIds = []) {
  const items = new Map(); // panel label -> reason
  const latest = latestMarkers(bloodWork);
  for (const marker of BLOOD_MARKERS) {
    const entry = latest[marker.id];
    if (entry && markerFlag(marker, entry.value))
      items.set(marker.panel, `${marker.label} was ${markerFlag(marker, entry.value)} on ${entry.date} — recheck to review with your doctor`);
  }
  for (const id of supplementIds)
    for (const panel of SUPPLEMENT_PANEL[id] || [])
      if (!items.has(panel)) items.set(panel, "you take a related supplement — worth reviewing levels with your doctor");
  if (!items.size && !latestReport(bloodWork))
    for (const panel of ["Vitamin D (25-OH)", "Vitamin B12", "Ferritin + CBC", "HbA1c + fasting glucose", "Lipid profile", "TSH"])
      items.set(panel, "common baseline panel — ask your doctor what fits you");
  return [...items.entries()].map(([panel, reason]) => ({ panel, reason }));
}
