// Summary service + export: buddy WhatsApp/email text, CSV/JSON. Consent checkboxes gate measurements and each activity type (run/walk/cycling, all default off); route, photos and blood work NEVER included. Supplements appear only as a tick (names/strengths stay private).
import { MEALS } from "../models/constants.js";
import { activitySummaryOptIns, speedKmh, fmtSpeedKmh } from "../models/activities.js";
export function createSummaryService(ctx) {
  const { $, addDays, completion, day, dayNutrition, download, fmtDuration, fmtPace, getDay, goals, measurementSummaryLine, paceSecPerKm, prettyDate, round, runSummaryLine, runsOn, streakAndWeek, waistHipRatio } = ctx;
  const mark = (score) => (score >= 1 ? "✅" : score > 0 ? "⚠️" : "❌");
  function mealSummaryLine(def, meal) {
    const parts = [...meal.chips];
    for (const d of meal.dishes) parts.push(d.servings === 1 ? d.name : `${d.name} ×${d.servings}`);
    if (meal.rotis > 0) parts.push(`Rotis: ${meal.rotis}`);
    if (meal.katoris > 0) parts.push(`Chutney/sabzi: ${meal.katoris} katori`);
    if (meal.notes) parts.push(meal.notes);
    return parts.join(", ");
  }
  function buildSummary(key = ctx.state.selectedDate, opts = {}) {
    const d = getDay(key); const g = goals();
    const { pct, done, total, scores } = completion(d);
    const scoreOf = (id) => scores.find((s) => s.id === id)?.score ?? 0;
    const workoutParts = [];
    // Run/walk/cycling reach the buddy ONLY via their per-activity opt-in
    // (default off) — including the workout line, not just activity lines.
    const actOpt = activitySummaryOptIns(ctx.state.settings);
    if (actOpt.run && d.workout.types.includes("running")) workoutParts.push(`Running${d.workout.runKm ? ` ${d.workout.runKm} km` : ""}`);
    if (actOpt.walk && d.workout.types.includes("walking")) workoutParts.push(`Walking${d.workout.walkKm ? ` ${d.workout.walkKm} km` : ""}`);
    if (actOpt.cycling && d.workout.types.includes("cycling")) workoutParts.push(`Cycling${d.workout.cyclingKm ? ` ${d.workout.cyclingKm} km` : ""}`);
    if (d.workout.types.includes("functional")) workoutParts.push("Functional training");
    if (d.workout.types.includes("strength")) workoutParts.push("Strength training");
    if (d.workout.types.includes("burpees")) workoutParts.push(`Burpees: ${d.workout.burpees}`);
    if (d.workout.notes) workoutParts.push(d.workout.notes);
    const lines = [
      `🌟 Daily Accountability Checklist — ${prettyDate(key)}`,
      `• Wake up, hot water - ${d.hotWater}/${g.hotWaterGoal} glasses ${mark(scoreOf("hotWater"))}`,
      `• Detox water (jeera water) ${mark(scoreOf("jeera"))}`,
    ];
    for (const def of MEALS) {
      const meal = d.meals[def.id];
      const text = mealSummaryLine(def, meal);
      if (def.id === "lunch") {
        lines.push(`• Air fried veggies (before lunch) - ${d.airFriedVeggies ? "had ✅" : "not had ❌"}`);
        lines.push(`• Lunch - ${text || "not logged"} ${mark(scoreOf("lunch"))}`);
      } else if (def.optional) {
        lines.push(`• ${def.label} - ${text || "skipped"} (optional)`);
      } else {
        lines.push(`• ${def.label} - ${text || "not logged"} ${mark(scoreOf(def.id))}`);
      }
    }
    lines.push(
      `• Workout - ${workoutParts.join(", ") || "not done"} (optional)`,
      `• Calf raises - ${d.calfRaises}/${g.breaksGoal} times ${d.calfRaises >= g.breaksGoal ? "✅" : d.calfRaises > 0 ? "⚠️" : "(optional)"}`,
      `• Eye blinking breaks - ${d.eyeBlinking}/${g.breaksGoal} times ${d.eyeBlinking >= g.breaksGoal ? "✅" : d.eyeBlinking > 0 ? "⚠️" : "(optional)"}`,
      `• Supplements ${d.supplements ? "✅" : "(optional)"}`,
      `• Steps - ${d.steps.toLocaleString()} ${mark(scoreOf("steps"))}`,
      `• Handful of soaked nuts ${d.soakedNuts ? "✅" : "(optional)"}`,
      `• Night detox ${mark(scoreOf("nightDetox"))}`,
      `• Meditation ${mark(scoreOf("meditation"))}`,
      `• Yoga Nidra ${mark(scoreOf("yogaNidra"))}`,
    );
    // Measurements/weight go to the buddy ONLY with explicit checkbox consent.
    if (ctx.state.settings.includeMeasurementsInSummary === true && opts.measurements !== false) {
      const mLine = measurementSummaryLine(key);
      if (mLine) lines.push(mLine);
    }
    // Activities go to the buddy ONLY per-type opt-in (all default off);
    // runSummaryLine itself filters by type. Route is never included.
    if (opts.runs !== false && opts.activities !== false) {
      const rLine = runSummaryLine(key);
      if (rLine) lines.push(rLine);
    }
    if (d.mood) lines.push(`• Mood ${d.mood}`);
    const n = dayNutrition(d).total;
    if (n.kcal > 0) lines.push(`• Est. ${Math.round(n.kcal)} kcal · ${round(n.protein, 1)}g protein · glycemic load ${round(n.gl, 1)}`);
    lines.push(`Done: ${done}/${total} items, ${pct}% overall`);
    return lines.join("\n");
  }
  function weeklySummary() {
    const parts = [];
    for (let i = 6; i >= 0; i--) {
      const key = addDays(ctx.state.selectedDate, -i);
      if (ctx.state.entries.has(key)) parts.push(buildSummary(key, { measurements: false, runs: false, activities: false })); // once, in today's summary
    }
    const { streak, weekScore } = streakAndWeek();
    return `${parts.join("\n\n")}\n\nStreak: ${streak} days · Week score: ${weekScore}%`;
  }
  function csvExport() {
    const header = ["Date", "Completion %", "Items done", "Hot water", "Jeera water",
      ...MEALS.flatMap((m) => [m.label, `${m.label} kcal`, `${m.label} protein g`]),
      "Air fried veggies (before lunch)", "Sautéed vegetables", "Rotis (lunch)", "Rotis (dinner)", "Steps", "Workout", "Running (km)", "Burpees",
      "Calf raise rounds", "Eye blinking rounds", "Supplements", "Soaked nuts", "Neuro mints",
      "Night detox", "Meditation", "Yoga Nidra", "Weight (kg)", "Waist (cm)", "Hips (cm)", "Chest (cm)",
      "Arms (cm)", "Thighs (cm)", "Neck (cm)", "Upper arm (cm)", "Thigh (cm)", "Waist-hip ratio", "Run distance (km)", "Run time", "Run avg pace (/km)", "Run avg HR (bpm)", "Run est. kcal (MET)", "Walk distance (km)", "Walk time", "Walk avg pace (/km)", "Walk avg HR (bpm)", "Walk est. kcal (MET)", "Cycling distance (km)", "Cycling time", "Cycling avg speed (km/h)", "Cycling avg HR (bpm)", "Cycling est. kcal (MET)", "Mood", "Calories", "Protein g", "Carbs g", "Fat g", "Fibre g",
      "Iron mg", "Calcium mg", "Vitamin C mg", "Vitamin B12 mcg", "Vitamin B6 mg", "Caffeine mg", "Est. glycemic load",
      "Supplements taken", "Vitamin D IU", "Vitamin K2 mcg", "Magnesium mg", "Zinc mg", "Potassium mg", "Sodium mg", "Folate mcg", "Vitamin A mcg", "Vitamin E mg", "EPA mg", "DHA mg", "Collagen g"];
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [...ctx.state.entries.keys()].sort().map((key) => {
      const d = ctx.state.entries.get(key); const { pct, done } = completion(d);
      const { perMeal, total } = dayNutrition(d);
      return [key, pct, done, d.hotWater, d.jeeraWater ? "yes" : "no",
        ...MEALS.flatMap((def) => [mealSummaryLine(def, d.meals[def.id]),
          Math.round(perMeal[def.id].kcal), round(perMeal[def.id].protein, 1)]),
        d.airFriedVeggies ? "yes" : "no",
        (d.meals.lunch.chips.includes("Sautéed vegetables")
          || d.meals.lunch.dishes.some((x) => /^sautéed vegetables$/i.test(x.name))) ? "yes" : "no",
        d.meals.lunch.rotis, d.meals.dinner.rotis,
        d.steps, d.workout.types.join("; "), d.workout.runKm ?? "", d.workout.burpees,
        d.calfRaises, d.eyeBlinking, d.supplements ? "yes" : "no", d.soakedNuts ? "yes" : "no",
        d.neuroMints, d.nightDetox ? "yes" : "no", d.meditation ? "yes" : "no", d.yogaNidra ? "yes" : "no",
        d.body.weightKg ?? "", d.body.waistCm ?? "", d.body.hipsCm ?? "", d.body.chestCm ?? "",
        d.body.armsCm ?? "", d.body.thighsCm ?? "",
        ...(() => { const m = ctx.state.measurements.find((x) => x.date === key);
          return [m?.neckCm ?? "", m?.upperArmCm ?? d.body.armsCm ?? "", m?.thighCm ?? d.body.thighsCm ?? "",
                  waistHipRatio(m) ?? (d.body.waistCm && d.body.hipsCm ? round(d.body.waistCm / d.body.hipsCm, 2) : "")]; })(),
        // Per-activity CSV columns (own export only; route never exported).
        ...["run", "walk", "cycling"].flatMap((type) => {
          const dr = runsOn(key, type);
          const dist = dr.reduce((s, r) => s + r.distanceM, 0);
          const mov = dr.reduce((s, r) => s + r.movingSec, 0);
          const hrs = dr.filter((r) => r.hrAvgBpm);
          const kcal = dr.reduce((s, r) => s + (r.caloriesKcal || 0), 0);
          return [dr.length ? round(dist / 1000, 2) : "", dr.length ? fmtDuration(mov) : "",
                  dr.length ? (type === "cycling" ? fmtSpeedKmh(speedKmh(dist, mov))
                    : fmtPace(paceSecPerKm(dist, mov))) : "",
                  hrs.length ? Math.round(hrs.reduce((s, r) => s + r.hrAvgBpm, 0) / hrs.length) : "",
                  dr.length && kcal ? kcal : ""];
        }),
        d.mood ?? "",
        Math.round(total.kcal), round(total.protein, 1), round(total.carbs, 1), round(total.fat, 1),
        round(total.fibre, 1), round(total.iron, 1), Math.round(total.calcium), Math.round(total.vitC),
        round(total.b12, 2), round(total.b6, 2), Math.round(total.caffeine), round(total.gl, 1),
        (d.supplementLog || []).map((e) => e.qty === 1 ? e.name : `${e.name} x${e.qty}`).join("; "),
        Math.round(total.vitD), round(total.vitK2, 1), Math.round(total.magnesium),
        round(total.zinc, 1), Math.round(total.potassium), Math.round(total.sodium),
        Math.round(total.folate), Math.round(total.vitA), round(total.vitE, 1),
        Math.round(total.epa), Math.round(total.dha), round(total.collagen, 1),
      ].map(q).join(",");
    });
    download("daily-accountability.csv", "\uFEFF" + [header.map(q).join(","), ...rows].join("\n"), "text/csv");
  }
  function aiPrompt() {
    const d = day(); const { total } = dayNutrition(d);
    return `Please analyse my day from my Daily Accountability tracker. Give: what went well, what was low, likely sugar/insulin peak times and which meals caused them, and 3-4 practical fixes using Indian foods. Note that glycemic-load figures are rough food-based estimates, not measured insulin or blood sugar.\n\n${buildSummary()}\n\nMeal times: ${MEALS.map((m) => `${m.label} ${d.meals[m.id].time}`).join(", ")}\nEstimated totals (food + supplements): ${Math.round(total.kcal)} kcal, protein ${round(total.protein, 1)}g, carbs ${round(total.carbs, 1)}g, fat ${round(total.fat, 1)}g, fibre ${round(total.fibre, 1)}g, glycemic load ${round(total.gl, 1)}, vitamin D ${Math.round(total.vitD)} IU, magnesium ${Math.round(total.magnesium)}mg, zinc ${round(total.zinc, 1)}mg. Some micros are partial estimates where food values are unknown.`;
  }
  return { mealSummaryLine, buildSummary, weeklySummary, csvExport, aiPrompt, mark };
}
