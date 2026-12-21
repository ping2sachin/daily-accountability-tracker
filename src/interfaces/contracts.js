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
//
// @typedef {Object} SummaryChannel   (buddy WhatsApp / email / copy / CSV / JSON)
// @property {(key?:string,opts?:Object)=>string} buildSummary
//   Measurements/weight included ONLY if settings.includeMeasurementsInSummary;
//   run line ONLY if settings.includeRunsInSummary; route + meal photos NEVER.
//
// @typedef {Object} AppState  (src/models/state.js - single mutable model)
// @property {Object} settings @property {Map<string,Object>} entries
// @property {Array<Object>} measurements @property {Array<Object>} runs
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
