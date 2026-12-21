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
import { SUPPLEMENT_CATALOG, allSupplements, supplementLogNutrition,
         sanitizeCustomSupplements } from "../src/models/supplements.js";
import { sanitizeBloodWork, nextTestDue, suggestedPanel, markerFlag,
         BLOOD_MARKERS } from "../src/models/bloodwork.js";
import { dishNutrition } from "../src/models/dishes.js";
import { createPhotoController } from "../src/controllers/photo.js";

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
// --- Supplements: catalogue strengths, editable, custom, nutrition source split
const suppIds = SUPPLEMENT_CATALOG.map((s) => s.id);
for (const id of ["vitamin-d3", "vitamin-k2-mk7", "vitamin-c", "collagen", "omega-3",
                  "magnesium", "vitamin-b12", "iron", "calcium", "zinc",
                  "multivitamin", "whey-protein"])
  assert.ok(suppIds.includes(id), `supplement catalogue has ${id}`);
assert.equal(SUPPLEMENT_CATALOG.find((s) => s.id === "vitamin-d3").unit, "IU");
assert.equal(SUPPLEMENT_CATALOG.find((s) => s.id === "vitamin-k2-mk7").unit, "mcg");
const edited = allSupplements({ supplementStrengths: { "vitamin-d3": 1000 } });
assert.equal(edited.find((s) => s.id === "vitamin-d3").nutrients.vitD, 1000,
  "edited strength scales nutrients");
const custom = sanitizeCustomSupplements([{ name: "Test herb", strength: 300, unit: "mg",
  nutrients: { magnesium: 50, bogus: 9 } }]);
assert.equal(custom[0].nutrients.magnesium, 50, "custom supplement nutrients kept");
assert.equal(custom[0].nutrients.bogus, undefined, "unknown nutrient keys dropped");
d.supplementLog = [{ id: "vitamin-d3", name: "Vitamin D3", qty: 1 },
                   { id: "omega-3", name: "Omega-3 (fish/algal oil)", qty: 2 },
                   { id: "collagen", name: "Collagen peptides", qty: 1 }];
const dn = ctx.dayNutrition(d);
assert.equal(dn.supplements.vitD, 2000, "supplement vitamin D counted");
assert.equal(dn.supplements.epa, 720, "omega-3 EPA counted x2 servings");
assert.equal(dn.total.vitD, dn.food.vitD + 2000, "total = food + supplements");
assert.ok(dn.supplements.protein >= 10, "collagen counts into protein");
assert.ok(supplementLogNutrition([{ id: "deleted-custom", name: "X", qty: 1 }], {}).vitD === undefined,
  "deleted custom supplement nutrients not invented");
// Summary: supplements tick only, no names/strengths, no blood work ever.
const s2 = ctx.buildSummary();
assert.match(s2, /Supplements/, "summary keeps supplements tick");
assert.doesNotMatch(s2, /Vitamin D3|Omega-3|Collagen|2000 IU/, "no supplement details to buddy");
assert.doesNotMatch(s2, /blood|HbA1c|ferritin/i, "no blood work to buddy");

// --- Micros: extended fields, unknown shown as gap not invented
const idli = dishNutrition(ctx.dishByName("Idli"), 1);
for (const k of ["magnesium", "zinc", "potassium", "folate", "vitA", "vitE"])
  assert.ok(idli[k] > 0, `dish micros include ${k}`);
const chicken = dishNutrition(ctx.dishByName("Chicken curry"), 1);
assert.ok(chicken._unknown.includes("vitD") && chicken._unknown.includes("epa"),
  "unknown micros flagged as gaps");
assert.equal(chicken.vitD, 0, "unknown micro contributes 0, not an invented value");
const customDish = ctx.sanitizeCustomDishes([{ name: "My dish", kcal: 100, protein: 5,
  carbs: 10, micros: { vitD: 400 } }])[0];
const customN = dishNutrition(customDish, 1);
assert.equal(customN.vitD, 400, "custom dish known micro used");
assert.ok(customN._unknown.includes("magnesium"), "custom dish missing micro is a gap");

// --- Photo: annotate-only share payload, annotation lines, correction hook
Object.assign(ctx, createPhotoController(ctx));
const payload = ctx.buddyPhotoSharePayload({ name: "meal.jpg" });
assert.deepEqual(Object.keys(payload), ["files"], "buddy photo payload has ONLY the image");
assert.equal(payload.text, undefined, "no message text with buddy photo");
const lines = ctx.annotationLines(d.meals.lunch, "lunch", "Lunch");
assert.ok(lines.some((l) => /Idli/.test(l)), "annotation labels the dish on the picture");
assert.ok(lines.some((l) => /kcal/.test(l) && /rough estimate/.test(l)),
  "annotation carries nutrition caption on the picture");
// --- Lunch photo: veggies auto-ticked, calories counted ONCE
const pd = ctx.getDay("2026-12-22");
assert.equal(pd.airFriedVeggies, false, "fresh day veggies unticked");
const veggiesKcal = ctx.dishByName("Air fried vegetables").kcal;
const idliKcal = ctx.dishByName("Idli").kcal;
const photoResult = ctx.applyPhotoDishes({ id: "lunch", label: "Lunch" }, pd.meals.lunch,
  [{ name: "Idli", servings: 1 }, { name: "Air fried vegetables", servings: 1 }], pd);
assert.equal(photoResult.added, 1, "lunch photo logs the main as a dish");
assert.equal(photoResult.airFriedVeggiesTicked, true, "lunch photo auto-ticks veggies");
assert.equal(pd.airFriedVeggies, true, "veggies ticked from photo");
assert.deepEqual(pd.meals.lunch.dishes.map((x) => x.name), ["Idli"],
  "veggies not also logged as a lunch dish (no double count)");
assert.equal(ctx.lunchScore(pd), 1, "main + auto-ticked veggies = full lunch");
assert.equal(ctx.dayNutrition(pd).perMeal.lunch.kcal, idliKcal + veggiesKcal,
  "veggies calories counted exactly once in lunch total");
assert.match(ctx.buildSummary("2026-12-22"), /Air fried veggies \(before lunch\) - had/,
  "summary shows veggies had after lunch photo");
// Manual tick + photo again: still once. Manually logged dish + tick: once.
ctx.applyPhotoDishes({ id: "lunch", label: "Lunch" }, pd.meals.lunch,
  [{ name: "Air fried vegetables", servings: 1 }], pd);
assert.equal(ctx.dayNutrition(pd).perMeal.lunch.kcal, idliKcal + veggiesKcal,
  "re-photo/manual tick does not double-count veggies");
const md = ctx.getDay("2026-12-24");
md.airFriedVeggies = true;
md.meals.lunch.dishes.push({ name: "Air fried vegetables", servings: 1 },
                           { name: "Idli", servings: 1 });
assert.equal(ctx.dayNutrition(md).perMeal.lunch.kcal, idliKcal + veggiesKcal,
  "manual dish + manual tick counted once");
// Idempotent both orders: manual tick -> photo, and photo -> manual tick.
const od = ctx.getDay("2026-12-25");
od.airFriedVeggies = true; // manual tick first
ctx.applyPhotoDishes({ id: "lunch", label: "Lunch" }, od.meals.lunch,
  [{ name: "Idli", servings: 1 }, { name: "Air fried vegetables", servings: 1 }], od);
assert.equal(od.airFriedVeggies, true, "manual tick then photo: tick stays true");
assert.deepEqual(od.meals.lunch.dishes.map((x) => x.name), ["Idli"],
  "manual tick then photo: no duplicate veggies meal entry");
assert.equal(ctx.dayNutrition(od).perMeal.lunch.kcal, idliKcal + veggiesKcal,
  "manual tick then photo: counted once");
const od2 = ctx.getDay("2026-12-26");
ctx.applyPhotoDishes({ id: "lunch", label: "Lunch" }, od2.meals.lunch,
  [{ name: "Idli", servings: 1 }, { name: "Air fried vegetables", servings: 1 }], od2);
od2.airFriedVeggies = true; // manual tick after photo auto-tick
assert.equal(ctx.dayNutrition(od2).perMeal.lunch.kcal, idliKcal + veggiesKcal,
  "photo then manual tick: counted once");
assert.deepEqual(od2.meals.lunch.dishes.map((x) => x.name), ["Idli"],
  "photo then manual tick: no duplicate veggies meal entry");
const lunchLines = ctx.annotationLines(pd.meals.lunch, "lunch", "Lunch");
assert.equal(lunchLines.filter((l) => /Air fried vegetables/.test(l)).length, 1,
  "annotation shows veggies exactly once");
// Other meal photos tick nothing beyond that meal.
const bd = ctx.getDay("2026-12-23");
ctx.applyPhotoDishes({ id: "breakfast", label: "Breakfast" }, bd.meals.breakfast,
  [{ name: "Idli", servings: 1 }], bd);
assert.equal(bd.airFriedVeggies, false, "breakfast photo does not tick veggies");
assert.equal(bd.jeeraWater, false, "breakfast photo does not tick jeera water");
assert.equal(bd.hotWater, 0, "breakfast photo does not tick hot water");
ctx.learnDishCorrection("masala dosai", "Masala dosa");
assert.equal(ctx.state.settings.dishCorrections.at(-1).matched, "Masala dosa",
  "dish-correction learning hook records locally");

// --- Blood work: sanitize, due dates, suggested panel, flags
const bw = sanitizeBloodWork({ intervalMonths: 6, reports: [
  { date: "2026-01-15", markers: { vitaminD: 12, b12: 150, hba1c: 5.4, bogus: 1 },
    attachmentName: "report.pdf" },
  { date: "not-a-date", markers: { vitaminD: 30 } },
]});
assert.equal(bw.reports.length, 1, "invalid blood report dropped");
assert.equal(bw.reports[0].markers.bogus, undefined, "unknown marker dropped");
assert.equal(nextTestDue(bw, "2026-06-01").status, "ok");
assert.equal(nextTestDue(bw, "2026-07-01").status, "due-soon");
assert.equal(nextTestDue(bw, "2026-08-01").status, "overdue");
assert.equal(nextTestDue(sanitizeBloodWork(null), "2026-08-01").status, "none");
assert.equal(nextTestDue(bw, "2026-06-01").dueDate, "2026-07-15", "due = last + interval");
const panel = suggestedPanel(bw, ["omega-3"]).map((p) => p.panel);
assert.ok(panel.some((p) => /Vitamin D/.test(p)), "low vitamin D -> recheck suggested");
assert.ok(panel.some((p) => /B12/.test(p)), "low B12 -> recheck suggested");
assert.ok(panel.some((p) => /Lipid/.test(p)), "omega-3 supplement -> lipids suggested");
assert.equal(markerFlag(BLOOD_MARKERS.find((m) => m.id === "hba1c"), 6.1), "high");
assert.equal(markerFlag(BLOOD_MARKERS.find((m) => m.id === "vitaminD"), 35), null);
assert.ok(ctx.state.bloodWork && Array.isArray(ctx.state.bloodWork.reports),
  "blood work state present, starts empty (no personal data)");

console.log("smoke tests passed:", DISHES.length, "dishes");
