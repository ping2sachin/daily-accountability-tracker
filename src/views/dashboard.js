// Dashboard view: nutrition bars, GL curve, weight trend.
import { MEALS } from "../models/constants.js";
export function createDashboardView(ctx) {
  const { $, esc, goals, mealNutrition, round } = ctx;
  // note: optional source split ("food X + supplements Y"); gap: value is a
  // partial estimate because some foods have unknown amounts (shown as ≥).
  function barRow(label, value, reference, unit, invert = false, note = "", gap = false) {
    const pct = reference ? Math.min(100, (value / reference) * 100) : 0;
    const cls = invert ? (value > reference ? "low" : "") : pct >= 90 ? "" : pct >= 60 ? "mid" : "low";
    return `<div class="bar-row"><span>${esc(label)}${note ? `<br><span class="muted small-text">${esc(note)}</span>` : ""}</span>
      <div class="bar-track"><div class="bar-fill ${cls}" style="width:${pct}%"></div></div>
      <span>${gap ? "≥" : ""}${round(value, value < 10 ? 1 : 0)} / ${reference} ${esc(unit)}</span></div>`;
  }
  function glCurveSvg(d) {
    const points = [];
    for (let mins = 360; mins <= 1440; mins += 15) {
      let level = 0;
      for (const def of MEALS) {
        const meal = d.meals[def.id];
        const gl = mealNutrition(meal, def.id).gl;
        if (!gl) continue;
        const [h, m] = meal.time.split(":").map(Number);
        const t = mins - (h * 60 + m);
        if (t >= 0 && t <= 240) level += gl * Math.exp(-((t - 50) ** 2) / (2 * 45 ** 2));
      }
      points.push([mins, level]);
    }
    const max = Math.max(10, ...points.map((p) => p[1]));
    const x = (mins) => 30 + ((mins - 360) / 1080) * 640;
    const y = (v) => 170 - (v / max) * 140;
    const path = points.map((p, i) => `${i ? "L" : "M"}${round(x(p[0]), 1)},${round(y(p[1]), 1)}`).join(" ");
    const peak = points.reduce((a, b) => (b[1] > a[1] ? b : a), points[0]);
    const peakTime = `${String(Math.floor(peak[0] / 60)).padStart(2, "0")}:${String(peak[0] % 60).padStart(2, "0")}`;
    const markers = MEALS.map((def) => {
      const [h, m] = d.meals[def.id].time.split(":").map(Number);
      const mx = x(h * 60 + m);
      return `<line x1="${mx}" y1="20" x2="${mx}" y2="170" stroke="#cbd5e1" stroke-dasharray="3 3"/>
        <text x="${mx}" y="186" font-size="11" text-anchor="middle" fill="#5f6b64">${def.label[0]}</text>`;
    }).join("");
    return `<svg class="chart" viewBox="0 0 700 200" role="img" aria-label="Estimated glycemic load curve">
      <rect x="30" y="20" width="640" height="50" fill="#fee2e2"/><rect x="30" y="70" width="640" height="50" fill="#fef9c3"/>
      <rect x="30" y="120" width="640" height="50" fill="#dcfce7"/>${markers}
      <path d="${path}" fill="none" stroke="#166534" stroke-width="2.5"/>
      <text x="30" y="14" font-size="12" fill="#5f6b64">Estimated peak ~${peakTime} (GL ${round(peak[1], 1)}) · food-based estimate, not a measurement</text>
    </svg>`;
  }
  function weightTrendSvg(rangeRows = null) {
    const rows = (rangeRows
      ? rangeRows.filter((r) => r.entry?.body.weightKg != null).map((r) => [r.key, r.entry])
      : [...ctx.state.entries.entries()].filter(([, d]) => d.body.weightKg != null)
          .sort(([a], [b]) => a.localeCompare(b)).slice(-30));
    if (rows.length < 2) return '<p class="muted">Log weight on at least two days to see the trend.</p>';
    const vals = rows.map(([, d]) => d.body.weightKg);
    const target = goals().targetWeightKg;
    const min = Math.min(...vals, target ?? Infinity) - 1, max = Math.max(...vals, target ?? -Infinity) + 1;
    const x = (i) => 30 + (i / (rows.length - 1)) * 640;
    const y = (v) => 160 - ((v - min) / (max - min)) * 130;
    const path = rows.map(([, d], i) => `${i ? "L" : "M"}${round(x(i), 1)},${round(y(d.body.weightKg), 1)}`).join(" ");
    const targetLine = target != null
      ? `<line x1="30" y1="${y(target)}" x2="670" y2="${y(target)}" stroke="#b45309" stroke-dasharray="5 4"/>
         <text x="670" y="${y(target) - 4}" font-size="11" text-anchor="end" fill="#b45309">target ${target} kg</text>` : "";
    return `<svg class="chart" viewBox="0 0 700 180" role="img" aria-label="Weight trend">
      ${targetLine}<path d="${path}" fill="none" stroke="#166534" stroke-width="2.5"/>
      <text x="30" y="176" font-size="11" fill="#5f6b64">${esc(rows[0][0])} · ${vals[0]} kg</text>
      <text x="670" y="176" font-size="11" text-anchor="end" fill="#5f6b64">${esc(rows.at(-1)[0])} · ${vals.at(-1)} kg</text></svg>`;
  }
  return { barRow, glCurveSvg, weightTrendSvg };
}
