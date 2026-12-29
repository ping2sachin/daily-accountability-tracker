// Analyse view/controller: Day/Week/Month tabs (Body/Activity delegated to their
// controllers). Lab reports live on the top-level Lab tab, not here.
import { MEALS, REFERENCES } from "../models/constants.js";
export function createAnalyseView(ctx) {
  const { $, NUTRIENTS, addDays, aiPrompt, barRow, bindBodyAnalysis, bindRunAnalysis, completion, day, dayNutrition, dayNutritionSources, esc, glCurveSvg, glRating, goals, lunchHasMain, measurementsSummaryText, prettyDate, renderAll, renderBodyAnalysis, renderRunAnalysis, round, runsSummaryText, storage, streakAndWeek, todayKey, weightTrendSvg, zeroNutrition } = ctx;
  // Day | Week | Month analysis. All figures are rough food-based estimates.
  // Averages count only days with logged food (kcal > 0); completion averages
  // count days that have an entry. Unlogged days are shown, never invented.

  const refFor = () => REFERENCES[goals().reference] || REFERENCES.male;
  const refLabel = () => goals().reference === "female" ? "average Indian woman" : "average Indian man";
  const shortDate = (key) => new Date(`${key}T12:00:00`)
    .toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  const monthLabel = (ym) => new Date(`${ym}-15T12:00:00`)
    .toLocaleDateString(undefined, { month: "long", year: "numeric" });

  function analysisRows(keys) {
    return keys.map((key) => {
      const entry = ctx.state.entries.get(key) || null;
      const dn = entry ? dayNutrition(entry) : null;
      const nutrition = dn ? dn.total : null;
      return { key, entry, nutrition, food: dn?.food || null, supplements: dn?.supplements || null,
               pct: entry ? completion(entry).pct : null,
               loggedFood: !!(nutrition && nutrition.kcal > 0) };
    });
  }
  const avgOf = (rows, fn) => rows.length ? rows.reduce((s, r) => s + fn(r), 0) / rows.length : 0;
  function avgNutrition(rows, field = "nutrition") {
    const avg = zeroNutrition();
    if (rows.length) for (const k of NUTRIENTS) avg[k] = avgOf(rows, (r) => r[field]?.[k] || 0);
    avg._unknown = [...new Set(rows.flatMap((r) => r[field]?._unknown || []))];
    return avg;
  }
  const avgSources = (rows) => ({ food: avgNutrition(rows, "food"),
                                  supplements: avgNutrition(rows, "supplements") });
  // Macro + micro bars vs RDA-ish references (rough estimates). When a
  // food/supplement source split is given, each bar is labelled with both
  // parts; nutrients with unknown food values show "≥" (partial estimate).
  function nutrientBars(n, ref, sources = null) {
    const src = (k) => {
      if (!sources) return "";
      const f = sources.food?.[k] || 0, s = sources.supplements?.[k] || 0;
      if (!f && !s) return "";
      return `food ${round(f, f < 10 ? 1 : 0)} + supplements ${round(s, s < 10 ? 1 : 0)}`;
    };
    const gap = (k) => (n._unknown || []).includes(k);
    const bar = (label, k, unit, invert = false, value = null, reference = null) =>
      barRow(label, value ?? n[k], reference ?? ref[k], unit, invert, src(k), gap(k));
    return `<h3 class="nutrient-head">Macros</h3>`
      + bar("Calories", "kcal", "kcal")
      + bar("Protein", "protein", "g")
      + bar("Carbs", "carbs", "g")
      + bar("Fat", "fat", "g")
      + bar("Fibre", "fibre", "g")
      + `<h3 class="nutrient-head">Vitamins (estimate)</h3>`
      + bar("Vitamin D", "vitD", "IU")
      + bar("Vitamin K2", "vitK2", "mcg")
      + bar("Vitamin C", "vitC", "mg")
      + bar("Vitamin B12", "b12", "mcg")
      + bar("Vitamin B6", "b6", "mg")
      + bar("Folate", "folate", "mcg")
      + bar("Vitamin A", "vitA", "mcg")
      + bar("Vitamin E", "vitE", "mg")
      + `<h3 class="nutrient-head">Minerals &amp; other (estimate)</h3>`
      + bar("Iron", "iron", "mg")
      + bar("Calcium", "calcium", "mg")
      + bar("Magnesium", "magnesium", "mg")
      + bar("Zinc", "zinc", "mg")
      + bar("Potassium", "potassium", "mg")
      + bar("Sodium", "sodium", "mg", true)
      + barRow("Omega-3 EPA+DHA", (n.epa || 0) + (n.dha || 0), ref.epaDha, "mg", false,
          sources ? `food ${round((sources.food.epa || 0) + (sources.food.dha || 0), 0)} + supplements ${round((sources.supplements.epa || 0) + (sources.supplements.dha || 0), 0)}` : "",
          gap("epa") || gap("dha"))
      + (n.collagen > 0 ? `<p class="muted small-text">Collagen: ${round(n.collagen, 1)} g (no daily reference; counted in protein).</p>` : "")
      + bar("Caffeine", "caffeine", "mg", true)
      + `<p class="muted small-text">Bars vs RDA-ish daily references for an ${refLabel()} — rough estimates, not personal targets. ≥ means some logged foods have unknown values, so the true total is higher (gap shown, not invented).</p>`;
  }

  // Sources view (same Analyse Day page): which logged food or supplement
  // contributed each macro/micro, ranked, plus the full per-item table.
  // Contributions come from dayNutritionSources, so they sum to the totals
  // in the bars above; unknown food micros stay gaps, never invented.
  const SOURCE_NUTRIENTS = [
    ["kcal", "Calories", "kcal"], ["protein", "Protein", "g"],
    ["carbs", "Carbs", "g"], ["fat", "Fat", "g"], ["fibre", "Fibre", "g"],
    ["vitD", "Vitamin D", "IU"], ["vitK2", "Vitamin K2", "mcg"],
    ["vitC", "Vitamin C", "mg"], ["b12", "Vitamin B12", "mcg"],
    ["b6", "Vitamin B6", "mg"], ["folate", "Folate", "mcg"],
    ["vitA", "Vitamin A", "mcg"], ["vitE", "Vitamin E", "mg"],
    ["iron", "Iron", "mg"], ["calcium", "Calcium", "mg"],
    ["magnesium", "Magnesium", "mg"], ["zinc", "Zinc", "mg"],
    ["potassium", "Potassium", "mg"], ["sodium", "Sodium", "mg"],
    ["epaDha", "Omega-3 EPA+DHA", "mg"], ["collagen", "Collagen", "g"],
    ["caffeine", "Caffeine", "mg"],
  ];
  const sourceValue = (item, k) => k === "epaDha"
    ? (item.nutrition.epa || 0) + (item.nutrition.dha || 0)
    : item.nutrition[k] || 0;
  const fmtSource = (v) => round(v, v < 10 && v % 1 ? 1 : 0);
  function sourcesCard(d, total) {
    const items = dayNutritionSources(d);
    if (!items.length)
      return `<div class="card"><h2>Sources</h2>
        <p class="muted">Log food or tick supplements and this shows exactly
        which item contributed each macro and micro.</p></div>`;
    const byNutrient = SOURCE_NUTRIENTS.map(([k, label, unit]) => {
      const dayTotal = k === "epaDha" ? (total.epa || 0) + (total.dha || 0) : total[k] || 0;
      if (!(dayTotal > 0)) return "";
      const top = items.map((item) => ({ item, value: sourceValue(item, k) }))
        .filter((x) => x.value > 0).sort((a, b) => b.value - a.value).slice(0, 3);
      if (!top.length) return "";
      const gap = (total._unknown || []).includes(k)
        || (k === "epaDha" && ((total._unknown || []).includes("epa")
                              || (total._unknown || []).includes("dha")));
      return `<div class="source-nutrient"><strong>${label}</strong>
        <span class="muted">${gap ? "≥" : ""}${fmtSource(dayTotal)} ${unit}</span>
        <ul class="source-list">${top.map(({ item, value }) =>
          `<li>${esc(item.name)} <span class="source-kind ${item.kind}">${item.kind}</span>
           - ${fmtSource(value)} ${unit} (${Math.round(value / dayTotal * 100)}%)</li>`).join("")}
        </ul></div>`;
    }).join("");
    const microText = (item) => SOURCE_NUTRIENTS.slice(5)
      .map(([k, label, unit]) => [label, sourceValue(item, k), unit])
      .filter(([, v]) => v > 0)
      .map(([label, v, unit]) => `${label} ${fmtSource(v)}${unit}`).join(" · ");
    const rows = [...items].sort((a, b) => (b.nutrition.kcal || 0) - (a.nutrition.kcal || 0))
      .map((item) => `<tr><td><strong>${esc(item.name)}</strong>
          <span class="source-kind ${item.kind}">${item.kind}</span>
          <div class="muted small-text">${esc(item.detail || "")}${item.unknown
            ? " · nutrients unknown (definition deleted)" : ""}</div>
          ${microText(item) ? `<div class="muted small-text">${esc(microText(item))}</div>` : ""}</td>
        ${["kcal", "protein", "carbs", "fat", "fibre"].map((k) =>
          `<td>${fmtSource(item.nutrition[k] || 0)}</td>`).join("")}</tr>`).join("");
    return `<div class="card"><h2>Sources - what contributed what</h2>
      <p class="muted">Top contributors per nutrient, then every logged item.
      Percentages are of the day total above; rough estimates, and ≥ means
      some foods have unknown values for that nutrient.</p>
      <div class="source-grid">${byNutrient}</div>
      <h3 class="nutrient-head">All items</h3>
      <div class="table-wrap"><table><tr><th>Source</th><th>kcal</th>
        <th>Protein g</th><th>Carbs g</th><th>Fat g</th><th>Fibre g</th></tr>
        ${rows}</table></div></div>`;
  }
  function statCards(cards) {
    return `<div class="stat-grid">${cards.map(([v, l]) =>
      `<div class="stat"><strong>${esc(v)}</strong><span>${esc(l)}</span></div>`).join("")}</div>`;
  }
  const emptyState = (msg) => `<div class="card empty-state"><p class="muted">${esc(msg)}</p></div>`;
  // Simple labelled bar chart; values may be null (shown as a gap).
  function miniBarsSvg(rows, valueFn, limit, format = (v) => Math.round(v)) {
    const values = rows.map(valueFn);
    const max = Math.max(limit || 0, ...values.filter((v) => v != null), 1);
    const w = 700 / rows.length;
    const rects = rows.map((r, i) => {
      const v = values[i];
      const label = new Date(`${r.key}T12:00:00`).toLocaleDateString(undefined, { weekday: "narrow" });
      if (v == null) return `<text x="${i * w + w / 2}" y="150" font-size="11" text-anchor="middle" fill="#9aa79e">–</text>
        <text x="${i * w + w / 2}" y="166" font-size="11" text-anchor="middle" fill="#5f6b64">${label}</text>`;
      const h = Math.max(2, (v / max) * 130);
      const fill = limit && v > limit * 1.2 ? "#ef4444" : limit && v > limit ? "#f59e0b" : "#22c55e";
      return `<rect x="${i * w + 10}" y="${150 - h}" width="${w - 20}" height="${h}" rx="4" fill="${fill}"/>
        <text x="${i * w + w / 2}" y="${142 - h}" font-size="11" text-anchor="middle">${esc(format(v))}</text>
        <text x="${i * w + w / 2}" y="166" font-size="11" text-anchor="middle" fill="#5f6b64">${label}</text>`;
    }).join("");
    const limitLine = limit
      ? `<line x1="0" y1="${150 - (limit / max) * 130}" x2="700" y2="${150 - (limit / max) * 130}" stroke="#b45309" stroke-dasharray="5 4"/>` : "";
    return `<svg class="chart" viewBox="0 0 700 180" role="img">${rects}${limitLine}</svg>`;
  }
  function weightChange(rows) {
    const weighed = rows.filter((r) => r.entry?.body.weightKg != null);
    if (weighed.length < 2) return null;
    const first = weighed[0], last = weighed.at(-1);
    return { first, last, delta: round(last.entry.body.weightKg - first.entry.body.weightKg, 1) };
  }
  function supplementIdeasCard(logged, ref) {
    const avg = avgNutrition(logged);
    const low = logged.length >= 3
      ? [["protein", "g", "dal, curd, eggs, paneer, sprouts"], ["fibre", "g", "vegetables, millets, whole dals"],
         ["iron", "mg", "ragi, leafy greens, dates — test haemoglobin/ferritin before iron supplements"],
         ["calcium", "mg", "curd, milk, ragi, sesame"], ["vitC", "mg", "amla, guava, citrus, capsicum"],
         ["b12", "mcg", "dairy, eggs — ask about a B12 test if persistently low"]]
        .filter(([k]) => avg[k] < ref[k] * 0.75)
      : [];
    return `<div class="card"><h2>Supplement ideas (food first)</h2>
      ${logged.length < 3 ? '<p class="muted">Needs at least 3 days with logged food in this period.</p>'
        : low.length
          ? `<ul class="insight-list">${low.map(([k, unit, tip]) =>
              `<li><strong>${k}</strong> averaging ${round(avg[k], 1)} ${unit}/day — try ${esc(tip)}. Discuss supplements with your doctor; no doses here.</li>`).join("")}</ul>`
          : '<p>No nutrient is averaging under 75% of reference in this period. 🎉</p>'}
      <p class="muted">Vitamin D, K2 and omega-3 estimates are partial (unknown for some foods) and count supplements you log. Low vitamin D is common in India — see the Lab tab for tracking reports and retest reminders. Estimates only, not medical advice.</p>
    </div>`;
  }
  // "Analyse with Muse" is the primary action (not copy-paste): Muse-built
  // copies wire it to native in-app/chat analysis, the Claude artifact calls
  // Claude in-artifact, and the plain browser reference honestly falls back to
  // copying the prompt. Hosts may inject window.__trackerAnalyse(prompt, kind)
  // returning analysis text (Muse space action / Claude complete()).
  const analysePlatform = () =>
    typeof window !== "undefined" && typeof window.__trackerAnalyse === "function" ? "muse"
    : typeof window !== "undefined" && window.Muse && typeof window.claude.complete === "function" ? "claude"
    : storage.backend === "claude" ? "claude" : "browser";
  const analyseName = () => analysePlatform() === "claude" ? "Claude" : "Muse";
  function analyseButton(kind, periodLabel) {
    return `<button class="btn primary big" type="button" data-analyse="${kind}">✨ Analyse ${esc(periodLabel)} with ${analyseName()}</button>
    <button class="btn small ghost analyse-copy" type="button" data-copy-prompt="${kind}">Copy prompt instead</button>
    <div class="analysis-result hidden" data-analysis-result="${kind}" role="status"></div>`;
  }
  async function runAnalysis(kind, resultEl, btn) {
    const prompt = analysisPrompt(kind);
    const show = (html) => { resultEl.innerHTML = html; resultEl.classList.remove("hidden"); };
    if (btn) btn.disabled = true;
    try {
      let text = null;
      if (typeof window.__trackerAnalyse === "function")
        text = await window.__trackerAnalyse(prompt, kind);
      else if (window.Muse && typeof window.claude.complete === "function")
        text = await window.claude.complete(prompt);
      if (text) {
        show(`<h3>✨ Analysis from ${analyseName()}</h3><div class="analysis-text">${esc(String(text)).replace(/\n/g, "<br>")}</div>
          <p class="muted small-text">Rough estimates only, not medical advice.</p>`);
        return;
      }
      throw new Error("native analysis unavailable");
    } catch {
      // Honest browser fallback: no native Muse/Claude here, so copy the prompt.
      let copied = false;
      try { await navigator.clipboard.writeText(prompt); copied = true; } catch { /* shown below */ }
      show(`<h3>✨ Analyse with Muse</h3>
        <p>Native analysis runs inside your Muse (or Claude) copy of this tracker — open it there and tap
        <strong>Analyse with ${analyseName()}</strong> and your ${analyseName()} reads your tracker data directly, no copy-paste.
        ${copied ? "For this browser copy, the analysis prompt has been copied — paste it into Muse or Claude." : "Copy the prompt below into Muse or Claude:"}</p>
        <details><summary>Analysis prompt</summary><pre class="summary-preview">${esc(prompt)}</pre></details>`);
    } finally { if (btn) btn.disabled = false; }
  }
  function bindAnalyseButtons(root) {
    root.querySelectorAll("[data-analyse]").forEach((b) => {
      b.onclick = () => {
        const el = root.querySelector(`[data-analysis-result="${b.dataset.analyse}"]`)
          || document.querySelector(`[data-analysis-result="${b.dataset.analyse}"]`);
        if (el) { el.innerHTML = "<p>Analysing…</p>"; el.classList.remove("hidden"); runAnalysis(b.dataset.analyse, el, b); }
      };
    });
    root.querySelectorAll("[data-copy-prompt]").forEach((b) => {
      b.onclick = async () => {
        try { await navigator.clipboard.writeText(analysisPrompt(b.dataset.copyPrompt)); alert("Prompt copied — paste it into Muse or Claude."); }
        catch { alert("Could not copy automatically."); }
      };
    });
  }

  function dayInsights(d, total, perMeal, ref) {
    const well = [], low = [], tips = [];
    const { pct, scores } = completion(d);
    if (pct >= 80) well.push(`Strong day overall — ${pct}% of required goals done.`);
    if (d.airFriedVeggies) well.push("Air-fried veggies before lunch: done. 🥦");
    else if (lunchHasMain(d.meals.lunch)) { low.push("Lunch main had, but air-fried veggies before lunch were missed."); tips.push("Keep a small bowl of air-fried veggies ready before lunch — fibre first steadies the meal."); }
    if (total.protein >= ref.protein * 0.9) well.push(`Protein on target (${round(total.protein, 0)}g).`);
    else if (total.kcal > 0 && total.protein < ref.protein * 0.6) { low.push(`Protein low (${round(total.protein, 0)}g vs ~${ref.protein}g reference).`); tips.push("Add dal, curd, eggs, paneer or sprouts to one meal."); }
    if (total.fibre >= ref.fibre * 0.9) well.push(`Fibre looking good (${round(total.fibre, 0)}g).`);
    else if (total.kcal > 0 && total.fibre < ref.fibre * 0.6) { low.push(`Fibre low (${round(total.fibre, 0)}g).`); tips.push("Vegetables, whole dals or millets at lunch/dinner lift fibre fast."); }
    const highMeals = MEALS.filter((def) => glRating(perMeal[def.id].gl) === "high");
    if (highMeals.length) { low.push(`High estimated glycemic load at ${highMeals.map((m) => m.label.toLowerCase()).join(", ")}.`); tips.push("Pair rice/roti with dal, curd or vegetables, or trim the portion by half a serving."); }
    else if (total.kcal > 0) well.push("No meal had a high estimated glycemic load.");
    if (d.steps >= goals().stepsGoal) well.push(`Steps goal reached (${d.steps.toLocaleString()}).`);
    else if (d.steps > 0) low.push(`Steps ${d.steps.toLocaleString()} of ${goals().stepsGoal.toLocaleString()} goal.`);
    for (const s of scores.filter((x) => x.score === 0 && !["lunch", "steps"].includes(x.id)))
      low.push(`${s.label} not done.`);
    if (!tips.length && total.kcal > 0) tips.push("Keep the same pattern tomorrow; consistency beats perfection.");
    return { well, low, tips };
  }

  function renderDayAnalysis() {
    const d = day(); const ref = refFor();
    const { perMeal, total, food, supplements } = dayNutrition(d);
    const hasFood = total.kcal > 0;
    const macroSplit = hasFood
      ? `Carbs ${Math.round((total.carbs * 4 / total.kcal) * 100)}% · Protein ${Math.round((total.protein * 4 / total.kcal) * 100)}% · Fat ${Math.round((total.fat * 9 / total.kcal) * 100)}%`
      : "Log a meal to see the split.";
    const mealTable = (fields, labels) => `<div class="table-wrap"><table><tr><th>Meal</th>${labels.map((l) => `<th>${l}</th>`).join("")}</tr>
      ${MEALS.map((def) => `<tr><td>${def.label}</td>${fields.map((f) => `<td>${round(perMeal[def.id][f], 1)}</td>`).join("")}</tr>`).join("")}
      <tr><td><strong>Total</strong></td>${fields.map((f) => `<td><strong>${round(total[f], 1)}</strong></td>`).join("")}</tr></table></div>`;
    const ins = dayInsights(d, total, perMeal, ref);
    const list = (items, fallback) => items.length
      ? `<ul class="insight-list">${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`
      : `<p class="muted">${esc(fallback)}</p>`;
    return `
    <p class="analysis-range">${esc(prettyDate(ctx.state.selectedDate))}${ctx.state.selectedDate === todayKey() ? " · today" : ""}</p>
    ${statCards([[`${completion(d).pct}%`, "goals done"], [`${Math.round(total.kcal)}`, "kcal"],
                 [`${round(total.protein, 0)}g`, "protein"], [`${round(total.gl, 0)}`, "glycemic load"]])}
    ${hasFood ? "" : emptyState("No food logged for this day yet — tick meals on the Today tab and the analysis fills in here.")}
    <div class="card"><h2>Day insights</h2>
      <h3 class="insight-head good">Went well</h3>${list(ins.well, "Tick a few items and wins will show up here.")}
      <h3 class="insight-head low">Low / missed</h3>${list(ins.low, "Nothing flagged. 🎉")}
      <h3 class="insight-head tip">Tips for tomorrow</h3>${list(ins.tips, "Log food to get practical tips.")}
      ${analyseButton("day", "day")}
    </div>
    <div class="card"><h2>Day vs reference (${refLabel()})</h2>
      ${nutrientBars(total, ref, { food, supplements })}
      <p class="muted">Macro split: ${macroSplit}</p>
      <p class="muted">Estimated glycemic load: <strong>${round(total.gl, 1)}</strong>
        (typical daily guide ~${ref.glLimit}). Rough food-based estimate, not a measurement.</p>
    </div>
    ${sourcesCard(d, total)}
    <div class="card"><h2>Per-meal nutrition</h2>
      ${mealTable(["kcal", "protein", "carbs", "fat", "fibre", "gl"],
                  ["kcal", "Protein g", "Carbs g", "Fat g", "Fibre g", "GL"])}
    </div>
    <div class="card"><h2>Micros per meal</h2>
      ${mealTable(["iron", "calcium", "magnesium", "zinc", "vitC", "vitD", "b12"],
                  ["Iron mg", "Calcium mg", "Magnesium mg", "Zinc mg", "Vit C mg", "Vit D IU", "B12 mcg"])}
      <p class="muted small-text">Food only per meal; supplements are counted in the day bars above, labelled by source. Vitamin D/K2 and EPA/DHA are unknown for some foods — those totals are partial estimates.</p>
    </div>
    <div class="card"><h2>Estimated sugar / insulin curve</h2>${glCurveSvg(d)}</div>`;
  }

  function renderWeekAnalysis() {
    const ref = refFor();
    const keys = Array.from({ length: 7 }, (_, i) => addDays(ctx.state.selectedDate, i - 6));
    const rows = analysisRows(keys);
    const present = rows.filter((r) => r.entry);
    const logged = rows.filter((r) => r.loggedFood);
    const avg = avgNutrition(logged);
    const { streak } = streakAndWeek();
    const weekScore = present.length ? Math.round(avgOf(present, (r) => r.pct)) : 0;
    const best = present.length ? present.reduce((a, b) => (b.pct > a.pct ? b : a)) : null;
    const worst = present.length ? present.reduce((a, b) => (b.pct < a.pct ? b : a)) : null;
    const wc = weightChange(rows);
    const missedAirFried = present.filter((r) => !r.entry.airFriedVeggies).length;
    const avgSteps = present.length ? Math.round(avgOf(present, (r) => r.entry.steps)) : 0;
    const stepsGoalDays = present.filter((r) => r.entry.steps >= goals().stepsGoal).length;
    const dayTable = `<div class="table-wrap"><table><tr><th>Day</th><th>Done %</th><th>kcal</th><th>Protein</th><th>Fibre</th><th>GL</th><th>Steps</th></tr>
      ${rows.map((r) => `<tr><td>${esc(shortDate(r.key))}</td>
        <td>${r.pct == null ? "–" : r.pct + "%"}</td>
        <td>${r.loggedFood ? Math.round(r.nutrition.kcal) : "–"}</td>
        <td>${r.loggedFood ? round(r.nutrition.protein, 1) : "–"}</td>
        <td>${r.loggedFood ? round(r.nutrition.fibre, 1) : "–"}</td>
        <td>${r.loggedFood ? round(r.nutrition.gl, 1) : "–"}</td>
        <td>${r.entry ? r.entry.steps.toLocaleString() : "–"}</td></tr>`).join("")}
      </table></div>`;
    return `
    <p class="analysis-range">${esc(shortDate(keys[0]))} – ${esc(shortDate(keys.at(-1)))} · ${present.length} of 7 days logged</p>
    ${statCards([[`${weekScore}%`, "week score"], [`${streak}`, "day streak 🔥"],
                 [`${logged.length ? Math.round(avg.kcal) : "–"}`, "avg kcal/day"],
                 [`${logged.length ? round(avg.protein, 0) + "g" : "–"}`, "avg protein/day"]])}
    ${present.length ? "" : emptyState("Nothing logged this week yet. Tick today on the Today tab and your week analysis starts here.")}
    <div class="card"><h2>Completion % by day</h2>
      ${miniBarsSvg(rows, (r) => r.pct, 80, (v) => `${v}%`)}
      <p class="muted">Dashed line = 80% streak threshold.</p></div>
    <div class="card"><h2>Calories by day</h2>
      ${miniBarsSvg(rows, (r) => r.loggedFood ? r.nutrition.kcal : null, ref.kcal)}</div>
    <div class="card"><h2>Protein by day (g)</h2>
      ${miniBarsSvg(rows, (r) => r.loggedFood ? r.nutrition.protein : null, ref.protein)}</div>
    <div class="card"><h2>Glycemic load by day</h2>
      ${miniBarsSvg(rows, (r) => r.loggedFood ? r.nutrition.gl : null, ref.glLimit)}
      <p class="muted">Rough food-based estimate, not measured blood sugar.</p></div>
    <div class="card"><h2>Weekly averages vs reference (${refLabel()})</h2>
      ${logged.length ? `${nutrientBars(avg, ref, avgSources(logged))}
        <p class="muted">Averaged over ${logged.length} day${logged.length === 1 ? "" : "s"} with logged food.
        Unlogged meals count as not eaten, so skipped logging makes averages look low.</p>`
        : '<p class="muted">Log meals to see weekly averages.</p>'}
    </div>
    <div class="card"><h2>Week patterns</h2>
      ${present.length ? `<ul class="insight-list">
        <li>Best day: <strong>${esc(shortDate(best.key))}</strong> at ${best.pct}%${worst.key !== best.key ? ` · lowest: <strong>${esc(shortDate(worst.key))}</strong> at ${worst.pct}%` : ""}.</li>
        <li>Air-fried veggies before lunch missed on <strong>${missedAirFried}</strong> of ${present.length} logged day${present.length === 1 ? "" : "s"}.</li>
        <li>Steps averaged <strong>${avgSteps.toLocaleString()}</strong>/day; goal reached on ${stepsGoalDays} day${stepsGoalDays === 1 ? "" : "s"}.</li>
        <li>${wc ? `Weight ${wc.first.entry.body.weightKg} kg → ${wc.last.entry.body.weightKg} kg (<strong>${wc.delta > 0 ? "+" : ""}${wc.delta} kg</strong>).`
                 : "Log weight on at least two days to see the week's change."}</li>
      </ul>` : '<p class="muted">Patterns appear once you have logged days.</p>'}
      ${analyseButton("week", "week")}
    </div>
    <div class="card"><h2>Day by day</h2>${dayTable}</div>
    ${supplementIdeasCard(logged, ref)}
    <div class="card"><h2>Weight trend</h2>${weightTrendSvg()}</div>`;
  }

  function renderMonthAnalysis() {
    const ref = refFor();
    if (!ctx.state.analysisMonth) ctx.state.analysisMonth = ctx.state.selectedDate.slice(0, 7);
    const ym = ctx.state.analysisMonth;
    const [y, m] = ym.split("-").map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const keys = Array.from({ length: daysInMonth },
      (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`);
    const rows = analysisRows(keys);
    const present = rows.filter((r) => r.entry);
    const logged = rows.filter((r) => r.loggedFood);
    const avg = avgNutrition(logged);
    const wc = weightChange(rows);
    // Longest >=80% run inside the month.
    let longest = 0, run = 0;
    for (const r of rows) { run = r.pct != null && r.pct >= 80 ? run + 1 : 0; longest = Math.max(longest, run); }
    const airFriedDays = present.filter((r) => r.entry.airFriedVeggies).length;
    const stepsTotal = present.reduce((s, r) => s + r.entry.steps, 0);
    const stepsGoalDays = present.filter((r) => r.entry.steps >= goals().stepsGoal).length;
    const highGlDays = logged.filter((r) => r.nutrition.gl > ref.glLimit).length;
    // Most-logged foods: dish servings + quick chips, by times logged.
    const foodCounts = new Map();
    for (const r of present) for (const def of MEALS) {
      const meal = r.entry.meals[def.id];
      for (const chip of meal.chips) foodCounts.set(chip, (foodCounts.get(chip) || 0) + 1);
      for (const d of meal.dishes) foodCounts.set(d.name, (foodCounts.get(d.name) || 0) + d.servings);
    }
    const topFoods = [...foodCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    // Calendar heatmap (weeks starting Sunday). Tap a day to open it in Day tab.
    const firstDow = new Date(`${ym}-01T12:00:00`).getDay();
    const cells = Array.from({ length: firstDow }, () => '<span class="heat-cell blank"></span>')
      .concat(rows.map((r) => {
        const future = r.key > todayKey();
        const cls = future ? "future" : r.pct == null ? "none"
          : r.pct >= 80 ? "good" : r.pct >= 40 ? "mid" : "low";
        return `<button type="button" class="heat-cell ${cls}${r.key === ctx.state.selectedDate ? " selected" : ""}"
          data-heat-day="${r.key}" ${future ? "disabled" : ""}
          title="${esc(shortDate(r.key))}${r.pct == null ? "" : ` · ${r.pct}%`}">
          ${Number(r.key.slice(8))}<span>${r.pct == null ? "" : r.pct + "%"}</span></button>`;
      })).join("");
    const insights = [];
    if (present.length) {
      insights.push(`Logged ${present.length} of ${keys.filter((k) => k <= todayKey()).length} days so far; average completion ${Math.round(avgOf(present, (r) => r.pct))}%.`);
      insights.push(`Air-fried veggies before lunch on ${airFriedDays} of ${present.length} logged days (${Math.round(airFriedDays / present.length * 100)}%).`);
      insights.push(`Steps goal reached on ${stepsGoalDays} days; ${stepsTotal.toLocaleString()} steps in total.`);
      if (logged.length) insights.push(`Average protein ${round(avg.protein, 0)}g/day vs ~${ref.protein}g reference; ${highGlDays} day${highGlDays === 1 ? "" : "s"} over the glycemic-load guide.`);
      if (wc) insights.push(`Weight ${wc.first.entry.body.weightKg} kg → ${wc.last.entry.body.weightKg} kg (${wc.delta > 0 ? "+" : ""}${wc.delta} kg this month).`);
    }
    return `
    <div class="month-nav">
      <button class="btn icon-btn" type="button" data-month-nav="-1" aria-label="Previous month">‹</button>
      <strong>${esc(monthLabel(ym))}</strong>
      <button class="btn icon-btn" type="button" data-month-nav="1" aria-label="Next month"
        ${ym >= todayKey().slice(0, 7) ? "disabled" : ""}>›</button>
    </div>
    <p class="analysis-range">${present.length} day${present.length === 1 ? "" : "s"} logged · ${logged.length} with food</p>
    ${statCards([[`${present.length ? Math.round(avgOf(present, (r) => r.pct)) : "–"}${present.length ? "%" : ""}`, "avg completion"],
                 [`${longest}`, "best streak (days)"],
                 [`${logged.length ? Math.round(avg.kcal) : "–"}`, "avg kcal/day"],
                 [`${wc ? `${wc.delta > 0 ? "+" : ""}${wc.delta} kg` : "–"}`, "weight change"]])}
    ${present.length ? "" : emptyState(`Nothing logged in ${monthLabel(ym)} yet. Days you tick will light up on the calendar below.`)}
    <div class="card"><h2>Completion calendar</h2>
      <div class="heat-grid heat-head">${["S", "M", "T", "W", "T", "F", "S"].map((d) => `<span>${d}</span>`).join("")}</div>
      <div class="heat-grid">${cells}</div>
      <p class="muted">Green ≥ 80% · amber 40–79% · red &lt; 40% · outline = not logged. Tap a day to analyse it.</p>
    </div>
    <div class="card"><h2>Month insights</h2>
      ${insights.length ? `<ul class="insight-list">${insights.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`
        : '<p class="muted">Insights appear once you have logged days this month.</p>'}
      ${analyseButton("month", "month")}
    </div>
    <div class="card"><h2>Monthly averages vs reference (${refLabel()})</h2>
      ${logged.length ? `${nutrientBars(avg, ref, avgSources(logged))}
        <p class="muted">Averaged over ${logged.length} day${logged.length === 1 ? "" : "s"} with logged food.
        Totals: ${Math.round(logged.reduce((s, r) => s + r.nutrition.kcal, 0)).toLocaleString()} kcal ·
        ${round(logged.reduce((s, r) => s + r.nutrition.protein, 0), 0)}g protein ·
        ${stepsTotal.toLocaleString()} steps. Rough estimates only.</p>`
        : '<p class="muted">Log meals to see monthly averages.</p>'}
    </div>
    <div class="card"><h2>Most-logged foods</h2>
      ${topFoods.length ? topFoods.map(([name, count]) =>
        `<div class="dish-row"><span class="name">${esc(name)}</span>
         <span class="muted">×${round(count, 1)}</span></div>`).join("")
        : '<p class="muted">Foods you log most often will rank here.</p>'}
    </div>
    ${supplementIdeasCard(logged, ref)}
    <div class="card"><h2>Weight trend</h2>${weightTrendSvg(rows)}</div>`;
  }


  function analysisPrompt(kind) {
    const ref = refFor();
    const caveat = "Glycemic-load figures are rough food-based estimates, not measured insulin or blood sugar. Give practical Indian-food fixes, no medical advice or supplement doses.";
    if (kind === "day") return aiPrompt();
    if (kind === "run") return `Please analyse my run/walk/cycling activities from my Daily Accountability tracker. Comment on weekly distance per activity, pace/speed trend, consistency and one practical focus for next week. Calorie figures are rough MET estimates. No medical advice or diagnoses. Route coordinates are intentionally not included.\n\n${runsSummaryText()}`;
    if (kind === "body") return `Please analyse my weekly body measurements from my Daily Accountability tracker. Comment on weight and tape-measurement trends, waist-hip ratio, and what to focus on next. No medical advice or diagnoses.\n\n${measurementsSummaryText()}${goals().targetWeightKg != null ? `\nTarget weight: ${goals().targetWeightKg} kg.` : ""}`;
    if (kind === "week") {
      const keys = Array.from({ length: 7 }, (_, i) => addDays(ctx.state.selectedDate, i - 6));
      const rows = analysisRows(keys);
      const logged = rows.filter((r) => r.loggedFood);
      const avg = avgNutrition(logged);
      const lines = rows.map((r) => `${shortDate(r.key)}: ${r.pct == null ? "not logged" : `${r.pct}% done`}` +
        (r.loggedFood ? `, ~${Math.round(r.nutrition.kcal)} kcal, ${round(r.nutrition.protein, 0)}g protein, GL ${round(r.nutrition.gl, 0)}` : "") +
        (r.entry ? `, ${r.entry.steps.toLocaleString()} steps, air-fried veggies ${r.entry.airFriedVeggies ? "had" : "missed"}` : ""));
      return `Please analyse my week from my Daily Accountability tracker (${shortDate(keys[0])} – ${shortDate(keys.at(-1))}). Give: patterns you see, what went well, what was low, and 3-4 practical fixes for next week. ${caveat}\n\n${lines.join("\n")}\n\nAverages over ${logged.length} days with logged food: ${Math.round(avg.kcal)} kcal, protein ${round(avg.protein, 1)}g, fibre ${round(avg.fibre, 1)}g, glycemic load ${round(avg.gl, 1)} (reference ~${ref.kcal} kcal, ${ref.protein}g protein, GL guide ${ref.glLimit}).\n\n${measurementsSummaryText()}\n\n${runsSummaryText()}`;
    }
    const ym = ctx.state.analysisMonth || ctx.state.selectedDate.slice(0, 7);
    const [y, m] = ym.split("-").map(Number);
    const keys = Array.from({ length: new Date(y, m, 0).getDate() },
      (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`);
    const rows = analysisRows(keys);
    const present = rows.filter((r) => r.entry);
    const logged = rows.filter((r) => r.loggedFood);
    const avg = avgNutrition(logged);
    const wc = weightChange(rows);
    return `Please analyse my month from my Daily Accountability tracker (${monthLabel(ym)}). Give: consistency patterns, what went well, what was low, and 3-4 practical fixes for next month. ${caveat}\n\nLogged ${present.length} days (${logged.length} with food). Average completion ${present.length ? Math.round(avgOf(present, (r) => r.pct)) : 0}%. Air-fried veggies before lunch on ${present.filter((r) => r.entry.airFriedVeggies).length} of ${present.length} logged days. Steps total ${present.reduce((s, r) => s + r.entry.steps, 0).toLocaleString()}.${wc ? ` Weight ${wc.first.entry.body.weightKg} kg → ${wc.last.entry.body.weightKg} kg (${wc.delta > 0 ? "+" : ""}${wc.delta} kg).` : ""}\n\nAverages over days with logged food: ${Math.round(avg.kcal)} kcal, protein ${round(avg.protein, 1)}g, fibre ${round(avg.fibre, 1)}g, glycemic load ${round(avg.gl, 1)} (reference ~${ref.kcal} kcal, ${ref.protein}g protein, GL guide ${ref.glLimit}).\n\n${measurementsSummaryText()}\n\n${runsSummaryText()}`;
  }

  function renderDashboard() {
    const root = $("dashboardRoot"); if (!root) return;
    // Lab reports moved to the top-level Lab tab; an old "blood" subtab
    // value falls back safely to Day.
    if (!["day", "week", "month", "body", "run"].includes(ctx.state.analysisTab))
      ctx.state.analysisTab = "day";
    document.querySelectorAll("[data-analysis-tab]").forEach((b) => {
      const active = b.dataset.analysisTab === ctx.state.analysisTab;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", String(active));
    });
    root.innerHTML = ctx.state.analysisTab === "week" ? renderWeekAnalysis()
      : ctx.state.analysisTab === "month" ? renderMonthAnalysis()
      : ctx.state.analysisTab === "body" ? renderBodyAnalysis()
      : ctx.state.analysisTab === "run" ? renderRunAnalysis()
      : renderDayAnalysis();
    root.innerHTML += `<div class="card lab-link-card"><p>🧪 <strong>Lab reports</strong> have their own tab now — markers, trends, supplements vs markers and next-test reminders, private to you.</p><button type="button" class="btn primary small" data-open-lab>Open Lab reports</button></div>`;
    if (ctx.state.analysisTab === "body") bindBodyAnalysis(root);
    if (ctx.state.analysisTab === "run") bindRunAnalysis(root);
    const openLab = root.querySelector("[data-open-lab]");
    if (openLab) openLab.onclick = () =>
      document.querySelector('[data-tab="lab"]')?.click();
    bindAnalyseButtons(root);
    root.querySelectorAll("[data-month-nav]").forEach((b) => {
      b.onclick = () => {
        const [y, m] = (ctx.state.analysisMonth || ctx.state.selectedDate.slice(0, 7)).split("-").map(Number);
        const d = new Date(y, m - 1 + Number(b.dataset.monthNav), 15);
        ctx.state.analysisMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        renderDashboard();
      };
    });
    root.querySelectorAll("[data-heat-day]").forEach((b) => {
      b.onclick = () => { ctx.state.selectedDate = b.dataset.heatDay; ctx.state.analysisTab = "day"; renderAll(); };
    });
  }
  return { analysisRows, avgNutrition, nutrientBars, sourcesCard, statCards, miniBarsSvg, weightChange, supplementIdeasCard, analyseButton, runAnalysis, bindAnalyseButtons, dayInsights, renderDayAnalysis, renderWeekAnalysis, renderMonthAnalysis, analysisPrompt, renderDashboard, refFor, refLabel, shortDate, monthLabel, avgOf, emptyState, analysePlatform, analyseName };
}
