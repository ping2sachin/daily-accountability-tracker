// Nutrition service: macro/micro/GL estimates (rough, labelled, not medical
// advice). Day totals split by source: food vs supplements, so Analyse can
// show where each nutrient came from. Unknown micros (see dishes.js) ride
// along in `_unknown` and totals are shown as partial estimates, never exact.
import { MEALS, CHIP_DISHES, REFERENCES } from "../models/constants.js";
import { dishNutrition, MICRO_KEYS } from "../models/dishes.js";
import { supplementLogNutrition } from "../models/supplements.js";
export function createNutrition(ctx) {
  const { dishByName, goals } = ctx;
  const NUTRIENTS = ["kcal", "protein", "carbs", "fat", "fibre", "gl", ...MICRO_KEYS];
  const zeroNutrition = () => ({ ...Object.fromEntries(NUTRIENTS.map((n) => [n, 0])), _unknown: [] });
  function addNutrition(acc, n) {
    if (!n) return acc;
    for (const k of NUTRIENTS) acc[k] += n[k] || 0;
    for (const k of n._unknown || []) if (!acc._unknown.includes(k)) acc._unknown.push(k);
    return acc;
  }

  function mealNutrition(meal, mealId, includeAirFriedVeggies = false) {
    const total = zeroNutrition();
    for (const chip of meal.chips)
      for (const [name, servings] of CHIP_DISHES[chip] || []) {
        const dish = dishByName(name);
        if (dish) addNutrition(total, dishNutrition(dish, servings));
      }
    for (const { name, servings } of meal.dishes) {
      const dish = dishByName(name);
      if (dish) addNutrition(total, dishNutrition(dish, servings));
    }
    if (includeAirFriedVeggies
        && !meal.dishes.some((d) => /^air fried vegetables$/i.test(d.name)))
      addNutrition(total, dishNutrition(dishByName("air fried vegetables"), 1));
    if (meal.rotis > 0) {
      const rotiName = mealId === "lunch" ? "jowar roti" : mealId === "dinner" ? "akki roti" : "wheat roti / chapati";
      addNutrition(total, dishNutrition(dishByName(rotiName), meal.rotis));
    }
    if (meal.katoris > 0)
      addNutrition(total, dishNutrition(dishByName("coconut chutney"), meal.katoris));
    return total;
  }
  function dayNutrition(d) {
    const perMeal = {}; const food = zeroNutrition();
    for (const def of MEALS) {
      perMeal[def.id] = mealNutrition(d.meals[def.id], def.id, def.id === "lunch" && d.airFriedVeggies);
      addNutrition(food, perMeal[def.id]);
    }
    if (d.neuroMints > 0) { // macros/micros only; never in WhatsApp summary
      addNutrition(food, { kcal: 6.5 * d.neuroMints, protein: 0.17 * d.neuroMints,
        carbs: 1.37 * d.neuroMints, fat: 0.04 * d.neuroMints, fibre: 0, gl: 0.5 * d.neuroMints,
        iron: 0, calcium: 0, vitC: 0, b12: 2.2 * d.neuroMints, b6: 0.7 * d.neuroMints,
        caffeine: 40 * d.neuroMints });
    }
    // Supplements count into the same macro/micro totals, labelled by source.
    const supplements = zeroNutrition();
    addNutrition(supplements, supplementLogNutrition(d.supplementLog, ctx.state?.settings));
    const total = zeroNutrition();
    addNutrition(total, food); addNutrition(total, supplements);
    // A supplement with a known amount does not erase a food-side gap.
    return { perMeal, total, food, supplements };
  }
  function glRating(gl) {
    const limit = REFERENCES[goals().reference]?.glLimit ?? 100;
    const scaled = gl / (limit / 100);
    return scaled < 10 ? "low" : scaled < 20 ? "medium" : "high";
  }
  return { addNutrition, mealNutrition, dayNutrition, glRating, NUTRIENTS, zeroNutrition };
}
