// Composition root: builds state, wires Model -> Service -> View ->
// Controller through one dependency bag (ctx), then starts the app.
// Cross-module calls resolve late through ctx, so layers never import
// each other in cycles. See ARCHITECTURE in README.md / SPEC.md.
import { createState } from "./models/state.js";
import { createUtils } from "./services/utils.js";
import { createDayModel } from "./models/day.js";
import { createDishRepository } from "./services/dish-repository.js";
import { createScoring } from "./services/scoring.js";
import { createNutrition } from "./services/nutrition.js";
import { createStorageService } from "./services/storage.js";
import { createSummaryService } from "./services/summary.js";
import { createHealthService } from "./services/health.js";
import { createTodayView } from "./views/today.js";
import { createDashboardView } from "./views/dashboard.js";
import { createAnalyseView } from "./views/analyse.js";
import { createSettingsController } from "./controllers/settings.js";
import { createRunTracker } from "./controllers/run.js";
import { createBodyTracker } from "./controllers/body.js";
import { createPhotoController } from "./controllers/photo.js";
import { createBloodWorkController } from "./controllers/bloodwork.js";
import { assertStorageAdapter, assertDishRepository } from "./interfaces/contracts.js";

const registry = {};
const ctx = { state: null };
// Late-bound wrappers: factories destructure these once; calls land on
// whichever module registered the real implementation.
const LATE = ["renderAll","renderDashboard","renderChecklist","changed","persist",
  "scheduleSave","loadState","saveSettings","buildSummary","weeklySummary","csvExport",
  "aiPrompt","completion","streakAndWeek","dayNutrition","dayNutritionSources","mealNutrition","dishByName",
  "searchDishes","allDishes","sanitizeCustomDishes","sanitizeDay","sanitizeSettings",
  "getDay","day","goals","statCards","analyseButton","emptyState","shortDate",
  "syncMeasurementCheckbox","syncRunCheckbox","fillSettingsForm","bindStaticEvents",
  "bindAnalyseButtons","analyseName","barRow","glCurveSvg","weightTrendSvg","glRating",
  "mealHasFood","lunchHasMain","lunchScore","addDays","todayKey","prettyDate","download",
  "$","esc","clamp01","round","fmtDuration","fmtPace","paceSecPerKm","runsOn","runsSummaryText",
  "runSummaryLine","activitySummaryLines","activitiesSummaryText","runCard","activityCard","renderRunAnalysis","bindRunAnalysis","sanitizeRuns","applyHealthSteps","syncActivityCheckboxes",
  "sanitizeMeasurements","measurementsFromEntries","measurementDue","waistHipRatio","fmtLen",
  "measurementsSummaryText","measurementSummaryLine","renderBodyAnalysis","bindBodyAnalysis",
  "weightSourceLabel","saveManualWeight","zeroNutrition","addNutrition",
  "mealPhotoSection","pruneExpiredPhotos","clearTodaysPhotos","emptyDay","renderBloodAnalysis","bindBloodAnalysis","renderLab","renderLabDashboard","bindLabDashboard","renderSupplementSettings"];
for (const name of LATE) ctx[name] = (...args) => registry[name](...args);
Object.defineProperty(ctx, "storage", { get: () => registry.storage });
Object.defineProperty(ctx, "STORAGE_KEY", { get: () => registry.STORAGE_KEY });
Object.defineProperty(ctx, "LEGACY_KEY", { get: () => registry.LEGACY_KEY });
Object.defineProperty(ctx, "NUTRIENTS", { get: () => registry.NUTRIENTS });

function register(mod) {
  Object.assign(registry, mod);
  for (const [k, v] of Object.entries(mod))
    if (!["storage", "STORAGE_KEY", "LEGACY_KEY", "NUTRIENTS"].includes(k)) ctx[k] = v;
  return mod;
}

const utils = register(createUtils(ctx));
ctx.state = createState(utils.todayKey());
// Accessors used by run/body controllers (their original ctx interface).
ctx.getRuns = () => ctx.state.runs; ctx.setRuns = (v) => { ctx.state.runs = v; };
ctx.getMeasurements = () => ctx.state.measurements;
ctx.setMeasurements = (v) => { ctx.state.measurements = v; };
ctx.getEntries = () => ctx.state.entries;
ctx.getSettings = () => ctx.state.settings;
ctx.getSelectedDate = () => ctx.state.selectedDate;
ctx.getAnalysisTab = () => ctx.state.analysisTab;
ctx.setAnalysisTab = (v) => { ctx.state.analysisTab = v; };

register(createDayModel(ctx));
assertDishRepository(register(createDishRepository(ctx)));
register(createScoring(ctx));
register(createNutrition(ctx));
const storageSvc = register(createStorageService(ctx));
assertStorageAdapter(storageSvc.storage);
register(createDashboardView(ctx));
register(createAnalyseView(ctx));
register(createTodayView(ctx));
register(createPhotoController(ctx));
register(createBloodWorkController(ctx));
register(createSummaryService(ctx));
register(createSettingsController(ctx));
ctx.runTracker = register(createRunTracker(ctx));
ctx.bodyTracker = register(createBodyTracker(ctx));
register(createHealthService(ctx)).installHostHooks();

// Foreground return only re-requests the GPS wake lock for a live
// activity the user started. It must NEVER trigger Apple Health sync
// (manual tap only, 2026-12-24 - battery).
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") ctx.runTracker.onVisible();
});

async function init() {
  ctx.bindStaticEvents();
  await ctx.loadState();
  ctx.$("storageStatus").textContent = `Private · saved in ${ctx.storage.label}`;
  ctx.$("welcomeCard").classList.toggle("hidden", ctx.state.settings.onboarded);
  ctx.$("appView").classList.remove("hidden");
  ctx.fillSettingsForm(); ctx.renderAll();
}
init();
