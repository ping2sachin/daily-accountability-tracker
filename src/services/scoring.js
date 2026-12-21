// Scoring service: 9 required items, partial credit, mandatory air-fried veggies.
export function createScoring(ctx) {
  const { $, addDays, clamp01, goals, todayKey } = ctx;
  function mealHasFood(meal) { return meal.chips.length > 0 || meal.dishes.length > 0; }
  // Lunch is one of the 9 required items, split in half: mandatory air-fried
  // veggies before lunch (0.5) + a lunch main (0.5). Sautéed vegetables and a
  // protein shake are sides/extras, so neither counts as the main on its own.
  function lunchHasMain(meal) {
    return meal.chips.some((c) => c !== "Protein shake" && c !== "Sautéed vegetables")
      || meal.dishes.some((d) => !/^(air fried vegetables|sautéed vegetables)$/i.test(d.name))
      || meal.rotis > 0;
  }
  function lunchScore(d) {
    return (d.airFriedVeggies ? 0.5 : 0) + (lunchHasMain(d.meals.lunch) ? 0.5 : 0);
  }
  function requiredScores(d) {
    const g = goals();
    return [
      { id: "hotWater", label: "Hot water", score: clamp01(d.hotWater / (g.hotWaterGoal || 2)) },
      { id: "jeera", label: "Jeera water", score: d.jeeraWater ? 1 : 0 },
      { id: "breakfast", label: "Breakfast", score: mealHasFood(d.meals.breakfast) ? 1 : 0 },
      { id: "lunch", label: "Lunch", score: lunchScore(d) },
      { id: "dinner", label: "Dinner", score: mealHasFood(d.meals.dinner) ? 1 : 0 },
      { id: "steps", label: "Steps", score: clamp01(d.steps / (g.stepsGoal || 5000)) },
      { id: "nightDetox", label: "Night detox", score: d.nightDetox ? 1 : 0 },
      { id: "meditation", label: "Meditation", score: d.meditation ? 1 : 0 },
      { id: "yogaNidra", label: "Yoga Nidra", score: d.yogaNidra ? 1 : 0 },
    ];
  }
  function completion(d) {
    const scores = requiredScores(d);
    const pct = Math.round((scores.reduce((s, x) => s + x.score, 0) / scores.length) * 100);
    const done = scores.filter((x) => x.score >= 1).length;
    return { pct, done, total: scores.length, scores };
  }
  function streakAndWeek() {
    let streak = 0;
    for (let i = 0; ; i++) {
      const key = addDays(todayKey(), -i);
      const d = ctx.state.entries.get(key);
      if (d && completion(d).pct >= 80) streak++;
      else if (i === 0) continue; // today still in progress
      else break;
      if (i > 365) break;
    }
    let sum = 0, counted = 0;
    for (let i = 0; i < 7; i++) {
      const d = ctx.state.entries.get(addDays(todayKey(), -i));
      if (d) { sum += completion(d).pct; counted++; }
    }
    return { streak, weekScore: counted ? Math.round(sum / counted) : 0 };
  }
  return { mealHasFood, lunchHasMain, lunchScore, requiredScores, completion, streakAndWeek };
}
