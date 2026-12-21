// Nutrition service: macro/micro/GL estimates (rough, labelled, not medical advice).
import { MEALS, CHIP_DISHES, REFERENCES } from "../models/constants.js";
import { dishNutrition } from "../models/dishes.js";
export function createNutrition(ctx) {
  const { dishByName, goals } = ctx;
  const NUTRIENTS = ["kcal", "protein", "carbs", "fat", "fibre", "gl", "iron", "calcium", "vitC", "b12", "b6", "caffeine"];
  const zeroNutrition = () => Object.fromEntries(NUTRIENTS.map((n) => [n, 0]));
  function addNutrition(acc, n) { for (const k of NUTRIENTS) acc[k] += n[k] || 0; return acc; }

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
    const perMeal = {}; const total = zeroNutrition();
    for (const def of MEALS) {
      perMeal[def.id] = mealNutrition(d.meals[def.id], def.id, def.id === "lunch" && d.airFriedVeggies);
      addNutrition(total, perMeal[def.id]);
    }
    if (d.neuroMints > 0) { // macros/micros only; never in WhatsApp summary
      addNutrition(total, { kcal: 6.5 * d.neuroMints, protein: 0.17 * d.neuroMints,
        carbs: 1.37 * d.neuroMints, fat: 0.04 * d.neuroMints, fibre: 0, gl: 0.5 * d.neuroMints,
        iron: 0, calcium: 0, vitC: 0, b12: 2.2 * d.neuroMints, b6: 0.7 * d.neuroMints,
        caffeine: 40 * d.neuroMints });
    }
    return { perMeal, total };
  }
  function glRating(gl) {
    const limit = REFERENCES[goals().reference]?.glLimit ?? 100;
    const scaled = gl / (limit / 100);
    return scaled < 10 ? "low" : scaled < 20 ? "medium" : "high";
  }
  return { addNutrition, mealNutrition, dayNutrition, glRating, NUTRIENTS, zeroNutrition };
}
