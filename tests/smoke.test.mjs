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
         referenceRangeText, markerSeries, markerTrend,
         BLOOD_MARKERS } from "../src/models/bloodwork.js";
import { createBloodWorkController } from "../src/controllers/bloodwork.js";
import { buildSuggestionRequest, sanitizeSupplementSuggestions, suggestionPromptText } from "../src/models/supplement-suggestions.js";
import { readFileSync } from "node:fs";
import { dishNutrition } from "../src/models/dishes.js";
import { createPhotoController } from "../src/controllers/photo.js";
import { MAX_MEAL_PHOTOS, addMealPhoto, clearDayPhotos, entriesWithoutPhotos,
         isPhotoExpired, migrateMealPhotos, pruneMealPhotos, removeMealPhoto }
  from "../src/models/photos.js";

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
assert.ok(lines.some((l) => /kcal/.test(l)) && lines.some((l) => /rough estimate/.test(l)),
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
// Lab dashboard helpers: reference ranges, series, trends (generic values).
const byId = Object.fromEntries(BLOOD_MARKERS.map((m) => [m.id, m]));
assert.equal(referenceRangeText(byId.calcium), "8.5-10.5 mg/dL", "two-sided range text");
assert.equal(referenceRangeText(byId.vitaminD), "≥ 20 ng/mL", "low-only range text");
assert.equal(referenceRangeText(byId.hba1c), "≤ 5.7 %", "high-only range text");
const bw2 = sanitizeBloodWork({ intervalMonths: 6, reports: [
  { date: "2026-07-15", markers: { vitaminD: 28, hba1c: 5.9 } },
  { date: "2026-01-15", markers: { vitaminD: 12 } },
]});
assert.deepEqual(markerSeries(bw2, "vitaminD"),
  [{ date: "2026-01-15", value: 12 }, { date: "2026-07-15", value: 28 }],
  "marker series across reports, oldest first");
const trend = markerTrend(bw2, "vitaminD");
assert.equal(trend.delta, 16, "trend delta vs previous report");
assert.equal(trend.direction, "up", "trend direction descriptive only");
assert.equal(markerTrend(bw2, "hba1c").delta, null, "single value has no delta");
assert.deepEqual(markerSeries(bw2, "zinc"), [], "unrecorded marker series empty");
// Lab is a top-level tab; Analyse no longer has a Blood subtab.
const indexHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");
assert.match(indexHtml, /data-tab="lab"/, "top-level Lab tab in tab bar");
assert.match(indexHtml, /id="tab-lab"/, "Lab tab section present");
assert.match(indexHtml, /id="labRoot"/, "Lab dashboard root present");
assert.doesNotMatch(indexHtml, /data-analysis-tab="blood"/,
  "no Blood segmented button under Analyse");
for (const sub of ["day", "week", "month", "body", "run"])
  assert.match(indexHtml, new RegExp(`data-analysis-tab="${sub}"`),
    `Analyse keeps ${sub} subtab`);
// Lab dashboard renders (string render, no DOM): overview, flagged marker
// with range + trend, supplements vs markers, add-report, history.
const labCtx = { ...ctx, changed: () => {}, persist: async () => {},
  $: () => null };
labCtx.state = { ...ctx.state, bloodWork: bw2,
  entries: new Map([["2026-07-20", { supplementLog:
    [{ id: "vitamin-d3", name: "Vitamin D3", qty: 1 }] }]]) };
Object.assign(labCtx, createBloodWorkController(labCtx));
const labHtml = labCtx.renderLabDashboard();
assert.match(labHtml, /Marker dashboard/, "lab marker dashboard renders");
assert.match(labHtml, /Outside common range/, "lab overview flagged card");
assert.match(labHtml, /high vs common lab range/, "out-of-range flag shown");
assert.match(labHtml, /common range ≥ 20 ng\/mL/, "reference range on marker card");
assert.match(labHtml, /\+16 ng\/mL vs/, "trend delta vs previous shown");
assert.match(labHtml, /Supplements vs markers/, "supplement-vs-marker section");
assert.match(labHtml, /Vitamin D3/, "logged supplement lined up with markers");
assert.match(labHtml, /Suggested next panel/, "suggested panel in Lab");
assert.match(labHtml, /id="bloodFile"[^>]*accept="image\/\*,application\/pdf"/,
  "photo/PDF upload kept");
assert.match(labHtml, /data-blood-delete=/, "history delete kept");
assert.match(labHtml, /never sent to your buddy/, "privacy framing in Lab");
assert.equal(labCtx.renderBloodAnalysis, labCtx.renderLabDashboard,
  "back-compat alias renders Lab dashboard");
// --- Supplement suggestions: dated cache, sanitising, request context
assert.match(labHtml, /Suggest supplements/, "suggest button in Lab tab");
assert.match(labHtml, /only when you tap/, "explicit-tap consent framing");
assert.match(labHtml, /check with your doctor\/coach/, "doctor check framing");
const sugg = sanitizeSupplementSuggestions({ generatedAt: "2026-12-21",
  summary: "Discuss vitamin D first.", cautions: ["Check interactions."],
  items: [{ name: "Example D3", retailer: "HealthKart", strength: "600 IU",
    pack: "60 tablets", packDays: 60, priceInr: 449, rating: 4.3,
    reviewCount: 120, url: "https://example.com/d3", why: "Vitamin D low.",
    caution: "K2 interacts with some blood thinners.", priority: "discuss-first" },
   { name: "Bad link", url: "javascript:alert(1)", priceInr: -5, rating: 9 }] });
assert.equal(sugg.items[0].perDayInr, 7.48, "per-day cost derived from pack days");
assert.equal(sugg.items[1].url, "", "non-https product link dropped");
assert.equal(sugg.items[1].priceInr, null, "invalid price stays unverified, not invented");
assert.equal(sugg.items[1].rating, null, "invalid rating stays unverified");
assert.equal(sanitizeSupplementSuggestions({ items: [] }), null, "empty cache rejected");
const req = buildSuggestionRequest({ bloodWork: bw2,
  nutritionAverages: { kcal: 1800, protein: 55 }, loggedDays: 3,
  supplementUsage: [{ name: "Vitamin D3", days: 2, lastDate: "2026-07-20" }],
  today: "2026-12-21" });
assert.ok(req.markers.some((m) => m.id === "vitaminD"), "request carries markers");
assert.ok(req.untestedMarkers.length > 0, "untested markers listed separately");
assert.match(req.nutrition.note, /sparse/, "sparse food logging called out");
assert.match(req.instructions.join(" "), /Do not buy/, "no auto-buy instruction");
assert.match(suggestionPromptText(req), /no diagnosis or prescription/,
  "copy-paste prompt carries safety framing");
labCtx.state.bloodWork = { ...bw2, suggestions: sugg };
const suggHtml = labCtx.renderLabDashboard();
assert.match(suggHtml, /Researched 2026-12-21/, "cache date shown with prices");
assert.match(suggHtml, /Example D3/, "cached product renders");
assert.match(suggHtml, /Refresh suggestions/, "refresh on demand offered");
assert.doesNotMatch(ctx.buildSummary(), /Example D3|HealthKart/,
  "suggestions never in buddy summary");


// --- Multiple photos per meal: migration, cap, removal, expiry, dedupe
assert.equal(MAX_MEAL_PHOTOS, 6, "max 6 photos per meal");
// Day model was built before the dish repository in this harness; rebuild
// it so sanitizeDay can resolve dish names (main.js late-binds this).
Object.assign(ctx, createDayModel(ctx));
// Legacy single-photo shapes migrate to a list without data loss.
const legacyObj = ctx.sanitizeDay({ meals: { lunch: {
  dishes: [{ name: "Idli", servings: 1 }],
  photo: { id: "old-1", dataUrl: "data:image/jpeg;base64,AAAA",
           createdAt: "2026-12-20T08:00:00.000Z",
           dishes: [{ name: "Idli", servings: 1 }] } } } });
assert.equal(legacyObj.meals.lunch.photos.length, 1, "legacy meal.photo migrates to list");
assert.equal(legacyObj.meals.lunch.photos[0].id, "old-1", "legacy photo id preserved");
assert.equal(legacyObj.meals.lunch.photos[0].dataUrl, "data:image/jpeg;base64,AAAA",
  "legacy photo image preserved");
assert.equal(legacyObj.meals.lunch.dishes.length, 1, "migration keeps logged dishes");
const legacyStr = migrateMealPhotos({ photoUrl: "https://example.invalid/meal.jpg" });
assert.equal(legacyStr.length, 1, "legacy photoUrl migrates");
assert.equal(legacyStr[0].url, "https://example.invalid/meal.jpg");
const legacyDup = migrateMealPhotos({
  photos: [{ id: "p1", url: "https://example.invalid/a.jpg" }],
  photo: { id: "p1", url: "https://example.invalid/a.jpg" } });
assert.equal(legacyDup.length, 1, "photo in both shapes kept once");
assert.deepEqual(ctx.emptyDay().meals.dinner.photos, [], "new meals start with empty photo list");
for (const slot of ["breakfast", "middaySnack", "lunch", "eveningSnack", "dinner"])
  assert.ok(Array.isArray(ctx.emptyDay().meals[slot].photos), `${slot} supports multiple photos`);
// Cap + removal (dishes untouched).
const capMeal = { dishes: [{ name: "Idli", servings: 1 }], photos: [] };
for (let i = 0; i < MAX_MEAL_PHOTOS; i++)
  assert.equal(addMealPhoto(capMeal, { id: `cap-${i}` }).ok, true, `photo ${i + 1} accepted`);
const overCap = addMealPhoto(capMeal, { id: "cap-over" });
assert.equal(overCap.ok, false, "7th photo rejected");
assert.match(overCap.error, /maximum/, "cap error is clear");
assert.equal(removeMealPhoto(capMeal, "cap-0"), true, "individual photo removed");
assert.equal(capMeal.photos.length, MAX_MEAL_PHOTOS - 1, "only that photo removed");
assert.equal(capMeal.dishes.length, 1, "removing a photo keeps logged dishes");
assert.equal(addMealPhoto(capMeal, { id: "cap-new" }).ok, true, "room again after removal");
// Expiry: 7 days from creation; legacy no-stamp ages from entry date.
const fresh = { id: "fresh", createdAt: "2026-12-20T10:00:00.000Z" };
assert.equal(isPhotoExpired(fresh, new Date("2026-12-27T09:59:00.000Z")), false,
  "photo kept inside 7 days");
assert.equal(isPhotoExpired(fresh, new Date("2026-12-27T10:00:00.000Z")), true,
  "photo expires at 7 days");
assert.equal(isPhotoExpired({ id: "legacy", createdAt: null },
  new Date("2026-12-28T00:00:00"), "2026-12-20"), true,
  "legacy photo without timestamp expires from entry date");
const pruneEntries = new Map([
  ["2026-12-20", { meals: { lunch: { dishes: [{ name: "Idli", servings: 1 }],
    photos: [{ id: "old", createdAt: "2026-12-20T10:00:00.000Z" }] } } }],
  ["2026-12-27", { meals: { lunch: { dishes: [],
    photos: [{ id: "new", createdAt: "2026-12-27T10:00:00.000Z" }] } } }],
]);
assert.equal(pruneMealPhotos(pruneEntries,
  { now: new Date("2026-12-28T10:00:00.000Z"), todayKey: "2026-12-28" }), 1,
  "7-day prune removes only the expired photo");
assert.equal(pruneEntries.get("2026-12-20").meals.lunch.dishes.length, 1,
  "expiry keeps logged dishes");
assert.equal(pruneEntries.get("2026-12-27").meals.lunch.photos.length, 1,
  "recent photo survives prune");
// End-of-day auto-clear: previous days go, today stays; clear-today empties all.
const eodEntries = new Map([
  ["2026-12-27", { meals: { lunch: { photos: [{ id: "y1" }, { id: "y2" }] },
                            dinner: { photos: [{ id: "y3" }] } } }],
  ["2026-12-28", { meals: { lunch: { photos: [{ id: "t1" }] } } }],
]);
assert.equal(pruneMealPhotos(eodEntries,
  { now: new Date("2026-12-28T09:00:00"), todayKey: "2026-12-28", autoClearDaily: true }), 3,
  "EOD auto-clear removes all previous-day photos");
assert.equal(eodEntries.get("2026-12-28").meals.lunch.photos.length, 1,
  "EOD auto-clear keeps today's photos");
assert.equal(clearDayPhotos(eodEntries.get("2026-12-28")), 1, "clear today removes today's photos");
assert.equal(eodEntries.get("2026-12-28").meals.lunch.photos.length, 0);
// Dedupe: same dish across multiple photos of one meal logs once.
const dd = ctx.getDay("2026-12-29");
const first = ctx.applyPhotoDishes({ id: "dinner", label: "Dinner" }, dd.meals.dinner,
  [{ name: "Idli", servings: 1 }], dd);
assert.equal(first.added, 1, "first photo logs the dish");
const second = ctx.applyPhotoDishes({ id: "dinner", label: "Dinner" }, dd.meals.dinner,
  [{ name: "Idli", servings: 1 }, { name: "Masala dosa", servings: 1 }], dd);
assert.equal(second.added, 1, "second photo logs only the new dish");
assert.deepEqual(second.skippedDuplicates, ["Idli"], "repeat dish reported as duplicate");
assert.equal(dd.meals.dinner.dishes.find((x) => x.name === "Idli").servings, 1,
  "same dish across photos counted once");
const dinnerKcal = ctx.dayNutrition(dd).perMeal.dinner.kcal;
ctx.applyPhotoDishes({ id: "dinner", label: "Dinner" }, dd.meals.dinner,
  [{ name: "Idli", servings: 1 }], dd);
assert.equal(ctx.dayNutrition(dd).perMeal.dinner.kcal, dinnerKcal,
  "third identical photo adds no calories");
// Explicit servings confirmation sets the meal total, idempotently.
const explicit = ctx.applyPhotoDishes({ id: "dinner", label: "Dinner" }, dd.meals.dinner,
  [{ name: "Idli", servings: 2, explicitServings: true }], dd);
assert.deepEqual(explicit.updatedServings, ["Idli"], "explicit portion updates servings");
assert.equal(dd.meals.dinner.dishes.find((x) => x.name === "Idli").servings, 2,
  "explicit servings respected as meal total");
ctx.applyPhotoDishes({ id: "dinner", label: "Dinner" }, dd.meals.dinner,
  [{ name: "Idli", servings: 2, explicitServings: true }], dd);
assert.equal(dd.meals.dinner.dishes.find((x) => x.name === "Idli").servings, 2,
  "re-confirming same portion does not double-count");
// Veggies single-count across multiple lunch photos, either tick order.
const vd = ctx.getDay("2026-12-30");
ctx.applyPhotoDishes({ id: "lunch", label: "Lunch" }, vd.meals.lunch,
  [{ name: "Air fried vegetables", servings: 1 }], vd);
ctx.applyPhotoDishes({ id: "lunch", label: "Lunch" }, vd.meals.lunch,
  [{ name: "Idli", servings: 1 }, { name: "Air fried vegetables", servings: 1 }], vd);
ctx.applyPhotoDishes({ id: "lunch", label: "Lunch" }, vd.meals.lunch,
  [{ name: "Idli", servings: 1 }, { name: "Air fried vegetables", servings: 1 }], vd);
vd.airFriedVeggies = true; // manual tick on top of photo auto-ticks
assert.equal(ctx.lunchScore(vd), 1, "multi-photo lunch: 0.5 veggies + 0.5 main");
assert.equal(ctx.dayNutrition(vd).perMeal.lunch.kcal, idliKcal + veggiesKcal,
  "veggies + main counted exactly once across lunch photos");
assert.deepEqual(vd.meals.lunch.dishes.map((x) => x.name), ["Idli"],
  "veggies never logged as a lunch dish from photos");
// Per-photo annotation describes that photo; duplicates flagged on picture.
const photoLines = ctx.annotationLines(vd.meals.lunch, "lunch", "Lunch",
  [{ name: "Air fried vegetables", servings: 1 }], { dateKey: "2026-12-30" });
assert.ok(photoLines.some((l) => /Air fried vegetables/.test(l)),
  "veggies photo annotated with veggies");
assert.ok(!photoLines.some((l) => /Idli/.test(l)),
  "per-photo annotation does not claim other photos' dishes");
const dupLines = ctx.annotationLines(dd.meals.dinner, "dinner", "Dinner",
  [{ name: "Idli", servings: 1 }], { duplicates: ["Idli"] });
assert.ok(dupLines.some((l) => /counted once/.test(l)),
  "duplicate photo annotation says counted once");
// Photos never enter summary or export; oversized/non-image rejected clearly.
dd.meals.dinner.photos = [{ id: "secret-photo", createdAt: new Date().toISOString(),
  dataUrl: "data:image/jpeg;base64,SECRET", dishes: [{ name: "Idli", servings: 1 }] }];
assert.doesNotMatch(ctx.buildSummary("2026-12-29"), /SECRET|secret-photo/,
  "photos never in buddy summary");
assert.deepEqual(entriesWithoutPhotos(ctx.state.entries)["2026-12-29"]
  .meals.dinner.photos, [], "photos stripped from JSON export");
assert.match(ctx.validatePhotoFile({ type: "text/plain", size: 10, name: "x.txt" }),
  /not an image/, "non-image rejected with clear message");
assert.match(ctx.validatePhotoFile({ type: "image/jpeg", size: 21 * 1024 * 1024, name: "big.jpg" }),
  /too large/, "oversized photo rejected with clear message");
assert.equal(ctx.validatePhotoFile({ type: "image/jpeg", size: 1024, name: "ok.jpg" }), null,
  "normal photo accepted");
assert.equal(ctx.state.settings.autoClearMealPhotosDaily, false,
  "end-of-day photo auto-clear defaults off");


// Single-file Claude build must strip ALL module syntax, including
// multi-line imports (src/controllers/photo.js) - a leftover import makes
// the whole artifact invalid JS. Regression test for that break.
{
  const { execFileSync } = await import("node:child_process");
  try {
    execFileSync("python3", ["tools/build-claude-artifact.py"],
      { cwd: new URL("..", import.meta.url), stdio: "pipe" });
    const bundle = readFileSync(
      new URL("../dist/claude-artifact.html", import.meta.url), "utf8");
    assert.doesNotMatch(bundle, /^(?:import|export)\b/m,
      "claude bundle has no leftover import/export");
    assert.match(bundle, /createPhotoController/,
      "claude bundle includes photo controller");
    assert.match(bundle, /createBloodWorkController/,
      "claude bundle includes Lab controller");
  } catch (err) {
    if (err.code !== "ENOENT") throw err; // python3 absent: build untestable
  }
}

console.log("smoke tests passed:", DISHES.length, "dishes");
