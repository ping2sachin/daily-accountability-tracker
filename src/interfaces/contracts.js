// Interface contracts (JSDoc typedefs + runtime shape checks).
// Every platform/host difference hides behind one of these interfaces, so
// Claude, Muse and plain-browser builds share all model/service/view code.
//
// @typedef {Object} StorageAdapter
// @property {string} backend  "claude" | "browser" | "memory" | "muse"
// @property {string} label    human label shown in the header
// @property {(key:string)=>Promise<string|null>} get
// @property {(key:string,value:string)=>Promise<void>} set
// @property {(key:string)=>Promise<void>} delete
//
// @typedef {Object} DishRepository
// @property {()=>Array<Object>} allDishes        built-in + user custom dishes
// @property {(name:string)=>Object|null} dishByName
// @property {(query:string,limit?:number)=>Array<Object>} searchDishes  alias-aware
// @property {(raw:any)=>Array<Object>} sanitizeCustomDishes
//
// @typedef {Object} HealthProvider   (Muse copies: Apple Health via host hooks;
//                                      Claude/browser: manual entry only)
// @property {(date:string,weightKg:number)=>Promise<{applied:boolean}>} applyHealthWeight
//   Manual weights are NEVER overwritten by a sync.
// @property {(date:string,steps:number)=>{applied:boolean}} applyHealthSteps
//   Contextual per-date steps; manual steps NEVER overwritten. Activities
//   never write steps (cycling is not steps; no walk/run double-count).
// @property {(activityOrId:any,hrAvgBpm:number,hrMaxBpm:number)=>{applied:boolean}}
//   applyHealthActivityHr — contextual HR attach for ONE finished
//   run/walk/cycling activity (host: window.__trackerSyncActivityHr push,
//   or window.__trackerFetchActivityHr(activityWithoutRoute) answering
//   {hrAvgBpm, hrMaxBpm}). Manual HR is NEVER overwritten. Claude/browser:
//   manual HR entry only.
//
// @typedef {Object} Activity  (src/models/activities.js; stored in the
//   legacy `runs` list, legacy entries without type migrate to "run")
// @property {string} id @property {"run"|"walk"|"cycling"} type
// @property {string} date @property {string} startedAt
// @property {number} distanceM @property {number} durationSec
// @property {number} movingSec @property {number[]} splits  per-km seconds
// @property {Array<{lat:number,lon:number,t?:number}>} route  PRIVATE:
//   own sandbox/browser only, no map tiles, never in summary/CSV/prompts
// @property {"gps"|"manual"|"health"} source
// @property {number|null} hrAvgBpm @property {number|null} hrMaxBpm
// @property {"manual"|"health"|null} hrSource
// @property {number|null} caloriesKcal  rough MET estimate, always labelled
//
// @typedef {Object} SummaryChannel   (buddy WhatsApp / email / copy / CSV / JSON)
// @property {(key?:string,opts?:Object)=>string} buildSummary
//   Measurements/weight included ONLY if settings.includeMeasurementsInSummary;
//   each activity type ONLY if settings.includeActivitiesInSummary[type]
//   (all default off; legacy includeRunsInSummary = Run opt-in only);
//   route, meal photos and blood work NEVER. Supplements tick only.
//
// @typedef {Object} MealPhoto  (src/models/photos.js; meal.photos[], max 6
//   per meal, legacy meal.photo migrates into the list on load)
// @property {string} id @property {string|null} createdAt  ISO timestamp
// @property {string|null} dataUrl  compressed annotated JPEG (reference build)
// @property {string|null} url      host/sandbox URL instead of dataUrl
// @property {Array<{name:string,servings:number}>} dishes  dishes in THIS photo
// @property {string[]} lines       annotation lines drawn on the image
//   Auto-deleted after 7 days (sooner with autoClearMealPhotosDaily or
//   "Clear today's photos"); never in summaries/exports; removing a photo
//   never removes logged dishes. Same dish across photos of one meal is
//   logged once (explicit servings confirmation sets the meal total).
//
// @typedef {Object} PhotoHost   (optional host hooks; Muse copies provide
//   detection + dish learning, Claude/browser fall back to "What's the dish?")
// @property {(file:File,mealId:string)=>Promise<Array<{name:string,servings:number,explicitServings?:boolean}>|null>} [window.__trackerDetectDish]
//   Called once per photo; several photos per meal are processed in order.
// @property {(correction:{entered:string,matched:string,date:string})=>void} [window.__trackerDishCorrection]
//   Buddy photo share is per photo, on explicit tap only, payload
//   { files: [annotatedImage] } ONLY — no text, never in the daily summary.
//
// @typedef {Object} SupplementSuggestionHost  (optional host hook; Muse
//   copies provide it, Claude/browser fall back to a copy-paste prompt)
// @property {(request:Object)=>Promise<Object>} [window.__trackerSuggestSupplements]
//   Called ONLY on an explicit "Suggest supplements" tap in the Lab tab.
//   request (src/models/supplement-suggestions.js buildSuggestionRequest):
//   latest markers + flags, untested markers, recent macro/micro daily
//   averages with logged-day count, current supplement log, and research
//   instructions. Resolves to { generatedAt, summary, cautions, basedOn,
//   items: [{ name, retailer, strength, pack, packDays, priceInr,
//   perDayInr, rating, reviewCount, url, why, caution, priority }] }.
//   Informational only: no diagnosis/prescription/dosing, no auto-buy;
//   unverified price/rating stay null. Result is cached dated in
//   bloodWork.suggestions; refresh replaces it. Never in buddy summary/CSV.
//
// @typedef {Object} AppState  (src/models/state.js - single mutable model)
// @property {Object} settings @property {Map<string,Object>} entries
// @property {Array<Object>} measurements @property {Array<Activity>} runs
// @property {Object} bloodWork  private reports; never in buddy summary
// @property {string} selectedDate @property {string} analysisTab
// @property {string|null} analysisMonth
//
// @typedef {Object} AppContext  dependency bag passed to every factory;
//   cross-module calls resolve late through ctx so controllers/views/services
//   never import each other in cycles. Composition root: src/main.js.

export function assertStorageAdapter(a) {
  for (const m of ["get", "set", "delete"])
    if (!a || typeof a[m] !== "function") throw new Error(`StorageAdapter missing ${m}()`);
  return a;
}
export function assertDishRepository(r) {
  for (const m of ["allDishes", "dishByName", "searchDishes"])
    if (!r || typeof r[m] !== "function") throw new Error(`DishRepository missing ${m}()`);
  return r;
}
