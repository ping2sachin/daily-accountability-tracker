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
import { SUPPLEMENT_CATALOG, allSupplements, supplementLogItems, supplementLogNutrition,
         sanitizeCustomSupplements, sanitizeSupplementSchedule,
         groupedSupplementSchedule, DEFAULT_SUPPLEMENT_SCHEDULE }
  from "../src/models/supplements.js";
import { sanitizeBloodWork, nextTestDue, suggestedPanel, markerFlag,
         referenceRangeText, markerSeries, markerTrend,
         BLOOD_MARKERS } from "../src/models/bloodwork.js";
import { createBloodWorkController } from "../src/controllers/bloodwork.js";
import { buildSuggestionRequest, sanitizeSupplementSuggestions, suggestionPromptText } from "../src/models/supplement-suggestions.js";
import { readFileSync } from "node:fs";
import { dishNutrition } from "../src/models/dishes.js";
import { createPhotoController } from "../src/controllers/photo.js";
import { createAnalyseView } from "../src/views/analyse.js";
import { ACTIVITY_TYPES, ACTIVITY_DEFS, activitySummaryOptIns,
         estimateActivityCalories, isGpsJump, sanitizeActivity,
         sanitizeActivities, syncDayWorkoutFromActivities,
         activityCountsTowardSteps } from "../src/models/activities.js";
import { createRunTracker } from "../src/controllers/run.js";
import { MAX_MEAL_PHOTOS, addMealPhoto, clearDayPhotos, entriesWithoutPhotos,
         isPhotoExpired, migrateMealPhotos, pruneMealPhotos, removeMealPhoto }
  from "../src/models/photos.js";

assert.equal(DISHES.length, 732, "732 dishes preserved");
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
assert.equal(ctx.searchDishes("sorry sugar").length, 5, "5 Sorry Sugar flavours searchable");
for (const q of ["hazel almond latte","silk chocolate mocha","sea salt caramel",
                 "french vanilla cloud","butter gooey toffee","coffee premix"])
  assert.ok(ctx.searchDishes(q).some((x) => x.name.startsWith("Sorry Sugar")),
    `Sorry Sugar searchable by ${q}`);
const ss = ctx.dishByName("Sorry Sugar Hazel Almond Latte coffee premix");
assert.equal(ss.kcal, 39); assert.equal(ss.fibre, 1.19); assert.equal(ss.fat, 0.14);
assert.equal(dishNutrition(ss).caffeine, 70, "Sorry Sugar caffeine estimate");
for (const q of ["godi dosa","wheat dosa","atta dosa"])
  assert.ok(ctx.searchDishes(q).some((x) => x.name.startsWith("Godi dosa")),
    `Godi dosa searchable by ${q}`);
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
assert.deepEqual(ctx.state.settings.includeActivitiesInSummary,
  { run: false, walk: false, cycling: false },
  "per-activity buddy opt-ins all default off");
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
// --- Supplement schedule: time-of-day grouping, repeat slots, totals
assert.deepEqual(sanitizeSupplementSchedule(undefined), DEFAULT_SUPPLEMENT_SCHEDULE,
  "older saves get the generic example schedule");
assert.deepEqual(sanitizeSupplementSchedule([]), [], "explicitly cleared schedule stays empty");
const groups = groupedSupplementSchedule({});
assert.deepEqual(groups.map((g) => g.id), ["morning", "lunch", "dinner", "night"],
  "schedule groups in Morning/Lunch/Dinner/Night order");
assert.deepEqual(groups.map((g) => g.entries.map((e) => e.supplementId)),
  [["vitamin-b12"], ["vitamin-d3-k2", "omega-3"], ["omega-3"], ["magnesium"]],
  "generic example schedule entries");
assert.ok(!DEFAULT_SUPPLEMENT_SCHEDULE.some((e) => e.supplementId === "whey-protein"),
  "whey not in the default schedule");
const schedLog = DEFAULT_SUPPLEMENT_SCHEDULE.map((e) =>
  ({ id: e.supplementId, name: e.supplementId, qty: e.supplementId === "magnesium" ? 2 : 1,
     slotId: e.entryId, timeOfDay: e.timeOfDay }));
const schedN = supplementLogNutrition(schedLog, {});
assert.equal(schedN.b12, 1500, "scheduled B12 strength counted");
assert.equal(schedN.vitD, 600, "scheduled D3 counted");
assert.equal(schedN.vitK2, 55, "scheduled K2 counted");
assert.equal(schedN.epa, 720, "omega-3 lunch+dinner EPA both counted");
assert.equal(schedN.dha, 480, "omega-3 lunch+dinner DHA both counted");
assert.equal(schedN.magnesium, 352, "magnesium x2 counted");
assert.equal(schedN.kcal, 20, "omega-3 calories counted into macros");
assert.equal(schedN.fat, 2, "omega-3 fat counted into macros");
assert.deepEqual(supplementLogNutrition([], {}), {}, "nothing ticked counts nothing");
// --- Sources view: per-item contributions sum back to day totals
{
  const sd = ctx.getDay("2027-01-05");
  sd.meals.breakfast.dishes.push({ name: "Idli", servings: 2 });
  sd.meals.lunch.chips.push("Sautéed vegetables");
  sd.airFriedVeggies = true;
  sd.meals.lunch.rotis = 2; sd.meals.lunch.katoris = 1;
  sd.neuroMints = 1;
  sd.supplementLog = [
    { id: "vitamin-d3-k2", name: "Vitamin D3 + K2 (MK-7)", qty: 1, timeOfDay: "lunch" },
    { id: "omega-3", name: "Omega-3 (fish/algal oil)", qty: 1, timeOfDay: "lunch" },
    { id: "omega-3", name: "Omega-3 (fish/algal oil)", qty: 1, timeOfDay: "dinner" },
    { id: "deleted-custom", name: "Old custom", qty: 1 },
  ];
  const sources = ctx.dayNutritionSources(sd);
  const totals = ctx.dayNutrition(sd).total;
  for (const k of ctx.NUTRIENTS) {
    const sum = sources.reduce((s, x) => s + (x.nutrition[k] || 0), 0);
    assert.ok(Math.abs(sum - totals[k]) < 1e-6,
      `sources sum to day total for ${k}`);
  }
  const idliSrc = sources.find((x) => x.name === "Idli");
  assert.equal(idliSrc.kind, "food", "food source labelled food");
  assert.match(idliSrc.detail, /Breakfast/, "food source shows meal");
  assert.equal(sources.filter((x) => x.name === "Air fried vegetables").length, 1,
    "air-fried veggies appear once in sources");
  const omega = sources.filter((x) => x.id === "omega-3");
  assert.equal(omega.length, 2, "omega-3 lunch and dinner are separate sources");
  assert.equal(omega[0].nutrition.epa, 360, "per-dose EPA in sources");
  const d3k2 = sources.find((x) => x.id === "vitamin-d3-k2");
  assert.equal(d3k2.nutrition.vitD, 600, "D3 source contribution");
  assert.equal(d3k2.nutrition.vitK2, 55, "K2 source contribution");
  const deleted = sources.find((x) => x.id === "deleted-custom");
  assert.equal(deleted.unknown, true, "deleted custom supplement flagged unknown");
  assert.equal(deleted.nutrition.kcal, 0, "deleted custom nutrients not invented");
  assert.ok(sources.some((x) => x.name === "Neuro mints"), "neuro mints in sources");
  assert.equal(supplementLogItems(sd.supplementLog, {}).length, 4,
    "supplementLogItems keeps every entry");
  // Rendered card: top contributors + all-items table, same Analyse page.
  const viewCtx = { ...ctx, $: () => null, barRow: () => "",
    bindBodyAnalysis: () => {}, bindRunAnalysis: () => {},
    glCurveSvg: () => "", weightTrendSvg: () => "",
    measurementsSummaryText: () => "", runsSummaryText: () => "",
    renderBodyAnalysis: () => "", renderRunAnalysis: () => "",
    renderAll: () => {}, aiPrompt: () => "" };
  Object.assign(viewCtx, createAnalyseView(viewCtx));
  const card = viewCtx.sourcesCard(sd, totals);
  assert.match(card, /Sources - what contributed what/, "sources card renders");
  assert.match(card, /Vitamin D[\s\S]*Vitamin D3 \+ K2/, "vitamin D contributor named");
  assert.match(card, /Omega-3 EPA\+DHA/, "EPA+DHA contributors shown");
  assert.match(card, /All items/, "all-items table shown");
  assert.match(card, /Idli/, "food item listed");
  assert.match(card, /nutrients unknown \(definition deleted\)/,
    "deleted supplement explained, not invented");
  assert.doesNotMatch(card, /coach/i, "buddy terminology in sources");
}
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
const pd = ctx.getDay("2027-06-22");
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
assert.match(ctx.buildSummary("2027-06-22"), /Air fried veggies \(before lunch\) - had/,
  "summary shows veggies had after lunch photo");
// Manual tick + photo again: still once. Manually logged dish + tick: once.
ctx.applyPhotoDishes({ id: "lunch", label: "Lunch" }, pd.meals.lunch,
  [{ name: "Air fried vegetables", servings: 1 }], pd);
assert.equal(ctx.dayNutrition(pd).perMeal.lunch.kcal, idliKcal + veggiesKcal,
  "re-photo/manual tick does not double-count veggies");
const md = ctx.getDay("2027-06-23");
md.airFriedVeggies = true;
md.meals.lunch.dishes.push({ name: "Air fried vegetables", servings: 1 },
                           { name: "Idli", servings: 1 });
assert.equal(ctx.dayNutrition(md).perMeal.lunch.kcal, idliKcal + veggiesKcal,
  "manual dish + manual tick counted once");
// Idempotent both orders: manual tick -> photo, and photo -> manual tick.
const od = ctx.getDay("2027-06-24");
od.airFriedVeggies = true; // manual tick first
ctx.applyPhotoDishes({ id: "lunch", label: "Lunch" }, od.meals.lunch,
  [{ name: "Idli", servings: 1 }, { name: "Air fried vegetables", servings: 1 }], od);
assert.equal(od.airFriedVeggies, true, "manual tick then photo: tick stays true");
assert.deepEqual(od.meals.lunch.dishes.map((x) => x.name), ["Idli"],
  "manual tick then photo: no duplicate veggies meal entry");
assert.equal(ctx.dayNutrition(od).perMeal.lunch.kcal, idliKcal + veggiesKcal,
  "manual tick then photo: counted once");
const od2 = ctx.getDay("2027-06-25");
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
const bd = ctx.getDay("2027-06-26"); // not today: earlier checks tick today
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



// --- Activities: Run / Walk / Cycling types, migration, GPS thresholds,
// MET calories, per-type buddy opt-ins, steps policy, HR attach.
assert.deepEqual(ACTIVITY_TYPES, ["run", "walk", "cycling"], "three activity types");
assert.equal(ACTIVITY_DEFS.cycling.metric, "speed", "cycling uses speed");
assert.equal(ACTIVITY_DEFS.walk.metric, "pace", "walk uses pace");
// Legacy saved runs (no type) migrate to run; aliases normalise.
const legacyRun = sanitizeActivity({ id: "old-1", date: "2026-12-20",
  distanceM: 5000, durationSec: 1800, movingSec: 1750, source: "gps",
  route: [{ lat: 13.1, lon: 77.6, t: 0 }, { lat: 13.11, lon: 77.61, t: 60 }] });
assert.equal(legacyRun.type, "run", "legacy run migrates to type=run");
assert.ok(legacyRun.caloriesKcal > 0, "legacy run gets MET calorie estimate");
assert.equal(sanitizeActivity({ date: "2026-12-20", type: "walking",
  distanceM: 3000, durationSec: 2400 }).type, "walk", "walking alias -> walk");
assert.equal(sanitizeActivity({ date: "2026-12-20", type: "bike",
  distanceM: 20000, durationSec: 3600 }).type, "cycling", "bike alias -> cycling");
assert.equal(sanitizeActivities([{ date: "bad", distanceM: 1, durationSec: 1 }]).length, 0,
  "invalid activity dropped");
// Per-activity GPS jump thresholds: same jump, different verdicts.
assert.equal(isGpsJump("walk", 100, 10), true, "10 m/s is a teleport on a walk");
assert.equal(isGpsJump("run", 100, 10), false, "10 m/s is a fast but real run");
assert.equal(isGpsJump("run", 130, 10), true, "13 m/s rejected even running");
assert.equal(isGpsJump("cycling", 200, 10), false, "20 m/s descent kept cycling");
assert.equal(isGpsJump("cycling", 300, 10), true, "30 m/s rejected cycling");
assert.ok(ACTIVITY_DEFS.walk.maxJumpSpeedMps < ACTIVITY_DEFS.run.maxJumpSpeedMps
  && ACTIVITY_DEFS.run.maxJumpSpeedMps < ACTIVITY_DEFS.cycling.maxJumpSpeedMps,
  "jump thresholds ordered walk < run < cycling");
// MET calories: labelled estimate, speed bands, weight handling.
const walkCal = estimateActivityCalories({ type: "walk", distanceM: 5000, movingSec: 3600 });
assert.equal(walkCal.assumedWeight, true, "no weight -> 70 kg assumption flagged");
assert.match(walkCal.label, /rough MET-based estimate/, "calories labelled estimate");
const rideCal = estimateActivityCalories({ type: "cycling", distanceM: 20000,
  movingSec: 3600, weightKg: 70 });
assert.ok(rideCal.kcal > walkCal.kcal, "cycling burns more than walking per hour");
assert.equal(estimateActivityCalories({ type: "run", distanceM: 10000,
  movingSec: 3600, weightKg: 140 }).kcal,
  2 * estimateActivityCalories({ type: "run", distanceM: 10000,
  movingSec: 3600, weightKg: 70 }).kcal, "calories scale with body weight");
// Opt-ins: legacy flag covers Run only, never Walk/Cycling.
assert.deepEqual(activitySummaryOptIns({ includeRunsInSummary: true }),
  { run: true, walk: false, cycling: false }, "legacy opt-in migrates to run only");
assert.deepEqual(activitySummaryOptIns({}),
  { run: false, walk: false, cycling: false }, "opt-ins default off");
assert.deepEqual(activitySummaryOptIns(
  { includeActivitiesInSummary: { walk: true } }),
  { run: false, walk: true, cycling: false }, "per-type opt-in respected");
// Steps policy: activities never write steps.
for (const type of ACTIVITY_TYPES)
  assert.equal(activityCountsTowardSteps(type), false, `${type} never adds steps`);
const moveDay = ctx.sanitizeDay({ steps: 4000, workout: { types: ["walking", "cycling"],
  walkKm: 3, cyclingKm: 20 } });
assert.equal(moveDay.stepsSource, "manual", "legacy steps treated as manual (protected)");
assert.deepEqual(moveDay.workout.types, ["walking", "cycling"], "walk/cycling workout types kept");
assert.equal(moveDay.workout.cyclingKm, 20, "cycling km kept");
syncDayWorkoutFromActivities(moveDay, sanitizeActivities([
  { date: "2026-12-20", type: "cycling", distanceM: 15000, durationSec: 2700 },
  { date: "2026-12-20", type: "walk", distanceM: 2500, durationSec: 1800 }]));
assert.equal(moveDay.steps, 4000, "cycling/walk sync leaves steps untouched (no double-count)");
assert.equal(moveDay.workout.cyclingKm, 15, "cycling km synced from activities");
assert.equal(moveDay.workout.walkKm, 2.5, "walk km synced from activities");
// Controller: picker render, metric text, summary lines, health attach.
ctx.state.runs = sanitizeActivities([
  { id: "a-run", date: "2026-12-21", type: "run", distanceM: 5000, durationSec: 1500,
    route: [{ lat: 13.1, lon: 77.6 }, { lat: 13.12, lon: 77.62 }] },
  { id: "a-walk", date: "2026-12-21", type: "walk", distanceM: 3000, durationSec: 2160 },
  { id: "a-ride", date: "2026-12-21", type: "cycling", distanceM: 20000, durationSec: 3600,
    hrAvgBpm: 130, hrSource: "manual" },
]);
const trackerCtx = { ...ctx, $: () => null, shortDate: (k) => k,
  getRuns: () => ctx.state.runs, setRuns: (v) => { ctx.state.runs = v; },
  getSelectedDate: () => "2026-12-21", getAnalysisTab: () => "run",
  setAnalysisTab: () => {}, statCards: (x) => JSON.stringify(x),
  analyseButton: () => "", emptyState: (s) => s,
  persist: async () => {}, renderAll: () => {}, renderDashboard: () => {} };
const tracker = createRunTracker(trackerCtx);
assert.match(tracker.metricText("cycling", 20000, 3600), /20\.0 km\/h/, "cycling speed km/h");
assert.match(tracker.metricText("walk", 3000, 2160), /12:00 \/km/, "walk pace min/km");
const actHtml = tracker.renderRunAnalysis();
for (const label of ["Run", "Walk", "Cycling"])
  assert.match(actHtml, new RegExp(`data-activity-type="${label.toLowerCase()}"`),
    `activity picker offers ${label}`);
assert.match(actHtml, /id="manualRunType"/, "manual entry has activity picker");
assert.match(actHtml, /rough MET estimate/, "calories labelled in activity UI");
assert.match(actHtml, /Cycling never counts as steps|never counts as steps/,
  "steps policy stated in UI");
assert.doesNotMatch(actHtml, /coach/i, "buddy terminology in activity UI");
// Buddy lines: all off -> none; walk only -> walk only; route never leaks.
ctx.state.settings.includeActivitiesInSummary = { run: false, walk: false, cycling: false };
ctx.state.settings.includeRunsInSummary = false;
assert.equal(tracker.activitySummaryLines("2026-12-21"), null,
  "no activity in buddy summary by default");
ctx.state.settings.includeActivitiesInSummary = { run: false, walk: true, cycling: true };
const actLines = tracker.activitySummaryLines("2026-12-21");
assert.match(actLines, /Walk - 3\.00 km/, "walk line when opted in");
assert.match(actLines, /Cycling - 20\.00 km.*20\.0 km\/h/, "cycling line shows speed");
assert.doesNotMatch(actLines, /Run -/, "run stays out when its opt-in is off");
assert.doesNotMatch(actLines, /13\.1|77\.6|lat|lon/, "route never in buddy activity lines");
assert.doesNotMatch(tracker.activitiesSummaryText(), /13\.1|77\.6/,
  "route never in analysis activity text");
// Full buddy summary honours per-type opt-ins incl. the workout line.
Object.assign(ctx, createSummaryService({ ...ctx,
  runSummaryLine: tracker.activitySummaryLines }));
const actDay = ctx.getDay("2026-12-21");
actDay.workout.types = ["running", "walking", "cycling"];
actDay.workout.runKm = 5; actDay.workout.walkKm = 3; actDay.workout.cyclingKm = 20;
const buddySummary = ctx.buildSummary("2026-12-21");
assert.match(buddySummary, /Walk - 3\.00 km/, "buddy summary includes opted-in walk");
assert.doesNotMatch(buddySummary, /Running 5 km|Run - 5/, "buddy summary excludes opted-out run");
ctx.state.settings.includeActivitiesInSummary = { run: false, walk: false, cycling: false };
assert.doesNotMatch(ctx.buildSummary("2026-12-21"), /Walk -|Cycling -|Walking|Cycling 20/,
  "all opt-ins off: no activity details to buddy");
// Health attach: manual HR/steps never overwritten; missing HR attaches.
assert.equal(tracker.applyHealthActivityHr("a-ride", 140, 160).applied, false,
  "manual HR never overwritten by Apple Health");
assert.equal(ctx.state.runs.find((r) => r.id === "a-ride").hrAvgBpm, 130,
  "manual HR value kept");
assert.equal(tracker.applyHealthActivityHr("a-run", 150, 172).applied, true,
  "Apple Health HR attaches to finished run");
assert.equal(ctx.state.runs.find((r) => r.id === "a-run").hrSource, "health",
  "attached HR marked health-sourced");
const stepsDay = ctx.getDay("2026-12-21");
stepsDay.steps = 6000; stepsDay.stepsSource = "manual";
assert.equal(tracker.applyHealthSteps("2026-12-21", 9000).applied, false,
  "manual steps never overwritten by sync");
assert.equal(stepsDay.steps, 6000, "manual step count kept");
stepsDay.steps = 0; stepsDay.stepsSource = null;
assert.equal(tracker.applyHealthSteps("2026-12-21", 9000).applied, true,
  "health steps apply when no manual entry");
assert.equal(stepsDay.stepsSource, "health", "synced steps marked health-sourced");
// Manual-only Apple Health (2026-12-24): no auto sync anywhere.
{
  const healthSrc = readFileSync(new URL("../src/services/health.js", import.meta.url), "utf8");
  const runSrc = readFileSync(new URL("../src/controllers/run.js", import.meta.url), "utf8");
  const mainSrc = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(healthSrc, /HEALTH_SYNC_MANUAL_ONLY = true/,
    "manual-only Apple Health flag present");
  assert.doesNotMatch(runSrc, /attached = await attachHealthHr/,
    "finishing an activity does not auto-attach Apple Health HR");
  assert.doesNotMatch(mainSrc, /visibilitychange[\s\S]{0,200}(syncSteps|syncWeight|SyncSteps|SyncWeight)/,
    "foreground return does not trigger Apple Health sync");
  assert.doesNotMatch(healthSrc + runSrc,
    /setInterval\([^)]*(syncSteps|syncWeight|attachHealthHr)/,
    "no interval/timer Apple Health sync");
}
// Snacks visible between meals (2026-12-24): chronological, optional,
// never hidden in a collapsed group.
{
  const todaySrc = readFileSync(new URL("../src/views/today.js", import.meta.url), "utf8");
  assert.doesNotMatch(todaySrc, /Snacks \(optional\)/,
    "no collapsed snacks group");
  const order = ["breakfast", "middaySnack", "lunch", "eveningSnack", "dinner"]
    .map((id) => todaySrc.indexOf(`meal("${id}")`));
  assert.ok(order.every((pos, i) => pos >= 0 && (i === 0 || pos > order[i - 1])),
    "meals render breakfast, midday snack, lunch, evening snack, dinner");
}
// Index: Activity tab + per-type opt-in checkboxes in Send and Settings.
for (const id of ["includeActivityRun", "includeActivityWalk", "includeActivityCycling",
                  "setIncludeActivityRun", "setIncludeActivityWalk", "setIncludeActivityCycling"])
  assert.match(indexHtml, new RegExp(`id="${id}"`), `opt-in checkbox ${id} present`);
assert.match(indexHtml, /data-analysis-tab="run"[^>]*>Activity</, "Analyse tab labelled Activity");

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
    assert.match(bundle, /ACTIVITY_DEFS/, "claude bundle includes activity model");
    assert.match(bundle, /data-activity-type/, "claude bundle includes activity picker");
    assert.match(bundle, /Sources - what contributed what/,
      "claude bundle includes sources view");
  } catch (err) {
    if (err.code !== "ENOENT") throw err; // python3 absent: build untestable
  }
}

console.log("smoke tests passed:", DISHES.length, "dishes");
