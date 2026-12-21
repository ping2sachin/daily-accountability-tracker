// Smoke + logic tests: node tests/smoke.test.mjs
import assert from "node:assert";
import { DISHES } from "../src/models/dishes.js";
import { createState } from "../src/models/state.js";
import { createUtils } from "../src/services/utils.js";
import { createDayModel } from "../src/models/day.js";
import { createDishRepository } from "../src/services/dish-repository.js";
import { createScoring } from "../src/services/scoring.js";
import { createNutrition } from "../src/services/nutrition.js";
import { createSummaryService } from "../src/services/summary.js";

assert.equal(DISHES.length, 726, "726 dishes preserved");
const ctx = {};
Object.assign(ctx, createUtils(ctx));
ctx.state = createState(ctx.todayKey());
Object.assign(ctx, createDayModel(ctx));
Object.assign(ctx, createDishRepository(ctx));
Object.assign(ctx, createScoring(ctx));
Object.assign(ctx, createNutrition(ctx));
// summary deps not needed for buildSummary core path
ctx.measurementSummaryLine = () => ""; ctx.runSummaryLine = () => "";
Object.assign(ctx, createSummaryService(ctx));

assert.ok(ctx.searchDishes("oats upma").length >= 1, "oats upma searchable");
assert.ok(ctx.searchDishes("uppittu").length >= 1, "alias search works");
const d = ctx.getDay(ctx.state.selectedDate);
assert.equal(ctx.completion(d).total, 9, "9 required items");
d.meals.lunch.dishes.push({ name: "Idli", servings: 1 });
assert.equal(ctx.lunchScore(d), 0.5, "lunch main without air-fried veggies = half");
d.airFriedVeggies = true;
assert.equal(ctx.lunchScore(d), 1, "lunch + mandatory air-fried veggies = full");
const n = ctx.dayNutrition(d).total;
assert.ok(n.kcal > 0, "nutrition computed");
const s = ctx.buildSummary();
assert.match(s, /Air fried veggies/, "summary flags air-fried veggies");
assert.doesNotMatch(s, /coach/i, "buddy terminology, never coach");
assert.equal(ctx.state.settings.includeMeasurementsInSummary, false, "measurements opt-in default off");
assert.equal(ctx.state.settings.includeRunsInSummary, false, "runs opt-in default off");
console.log("smoke tests passed:", DISHES.length, "dishes");
