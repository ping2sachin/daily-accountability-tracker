// Day model: empty/sanitised day entries. Depends on ctx.state + constants.
import { MEALS } from "./constants.js";
import { sanitizeSupplementLog } from "./supplements.js";
import { migrateMealPhotos } from "./photos.js";
export function createDayModel(ctx) {
  const { $, completion, dishByName } = ctx;
  function emptyMeal(def) {
    return { chips: [], dishes: [], photos: [], notes: "", time: def.defaultTime, rotis: 0, katoris: 0 };
  }
  function emptyDay() {
    const meals = {}; for (const m of MEALS) meals[m.id] = emptyMeal(m);
    return {
      hotWater: 0, jeeraWater: false, airFriedVeggies: false, meals, steps: 0, stepsSource: null, // "manual" | "health" | null; manual steps never overwritten by sync
      workout: { types: [], runKm: null, walkKm: null, cyclingKm: null, burpees: 0, notes: "" },
      calfRaises: 0, eyeBlinking: 0, supplements: false, supplementLog: [], soakedNuts: false,
      neuroMints: 0, nightDetox: false, meditation: false, yogaNidra: false,
      body: { weightKg: null, weightSource: null, waistCm: null, hipsCm: null, chestCm: null, armsCm: null, thighsCm: null },
      mood: null,
    };
  }
  // Coerce imported/loaded data into the expected shape (never trust raw JSON).
  function sanitizeDay(raw) {
    const day = emptyDay();
    if (!raw || typeof raw !== "object") return day;
    const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
    const bool = (v) => v === true;
    day.hotWater = num(raw.hotWater); day.jeeraWater = bool(raw.jeeraWater);
    day.steps = Math.max(0, num(raw.steps));
    day.stepsSource = day.steps > 0
      ? (raw.stepsSource === "health" ? "health" : "manual") : null;
    day.calfRaises = num(raw.calfRaises);
    day.eyeBlinking = num(raw.eyeBlinking);
    day.supplementLog = sanitizeSupplementLog(raw.supplementLog);
    // Legacy single tick kept: true if ticked the old way or anything logged.
    day.supplements = bool(raw.supplements) || day.supplementLog.length > 0;
    day.soakedNuts = bool(raw.soakedNuts); day.neuroMints = num(raw.neuroMints);
    day.nightDetox = bool(raw.nightDetox); day.meditation = bool(raw.meditation);
    day.yogaNidra = bool(raw.yogaNidra);
    day.mood = ["😞", "😐", "🙂", "😄"].includes(raw.mood) ? raw.mood : null;
    if (raw.workout && typeof raw.workout === "object") {
      day.workout.types = Array.isArray(raw.workout.types)
        ? raw.workout.types.filter((t) => ["running", "walking", "cycling", "functional", "strength", "burpees"].includes(t)) : [];
      for (const k of ["runKm", "walkKm", "cyclingKm"])
        day.workout[k] = Number.isFinite(+raw.workout[k]) && raw.workout[k] != null ? +raw.workout[k] : null;
      day.workout.burpees = num(raw.workout.burpees);
      day.workout.notes = String(raw.workout.notes ?? "").slice(0, 500);
    }
    if (raw.body && typeof raw.body === "object") {
      for (const k of Object.keys(day.body)) {
        if (k === "weightSource") continue;
        const v = raw.body[k];
        day.body[k] = v != null && Number.isFinite(+v) ? +v : null;
      }
      day.body.weightSource = day.body.weightKg == null ? null
        : raw.body.weightSource === "health" ? "health" : "manual";
    }
    for (const def of MEALS) {
      const m = raw.meals?.[def.id]; if (!m || typeof m !== "object") continue;
      const meal = day.meals[def.id];
      meal.chips = Array.isArray(m.chips) ? m.chips.filter((c) => def.chips.includes(c)) : [];
      meal.dishes = Array.isArray(m.dishes) ? m.dishes
        .filter((d) => d && dishByName(d.name))
        .map((d) => ({ name: dishByName(d.name).name,
                       servings: Math.max(0.5, Math.min(10, num(d.servings, 1))) })) : [];
      // Multi-photo list; legacy single-photo shapes (meal.photo etc.)
      // migrate into it here, so old entries load without data loss.
      meal.photos = migrateMealPhotos(m);
      meal.notes = String(m.notes ?? "").slice(0, 500);
      meal.time = /^\d{2}:\d{2}$/.test(m.time) ? m.time : def.defaultTime;
      meal.rotis = num(m.rotis); meal.katoris = num(m.katoris);
    }
    // Air-fried veggies replaced sautéed vegetables as the mandatory pre-lunch
    // item; map the old lunch.sauteedVeg flag onto it so past entries keep
    // their lunch completion instead of dropping to partial.
    day.airFriedVeggies = bool(raw.airFriedVeggies)
      || bool(raw.meals?.lunch?.airFriedVeggies)
      || bool(raw.meals?.lunch?.sauteedVeg);
    return day;
  }
  function getDay(key) {
    if (!ctx.state.entries.has(key)) {
      const day = emptyDay();
      // Carry body measurements forward from the most recent earlier entry.
      const prev = [...ctx.state.entries.keys()].filter((k) => k < key).sort().pop();
      if (prev) day.body = { ...ctx.state.entries.get(prev).body };
      ctx.state.entries.set(key, day);
    }
    return ctx.state.entries.get(key);
  }
  const day = () => getDay(ctx.state.selectedDate);
  const goals = () => ctx.state.settings.goals;
  return { emptyMeal, emptyDay, sanitizeDay, getDay, day, goals };
}
