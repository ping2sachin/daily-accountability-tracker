// StorageAdapter implementations (Claude window.storage / localStorage / memory) + state load/persist.
import { DEFAULT_SETTINGS } from "../models/constants.js";
import { sanitizeCustomSupplements, sanitizeSupplementSchedule, sanitizeSupplementStrengths } from "../models/supplements.js";
import { sanitizeBloodWork, emptyBloodWork } from "../models/bloodwork.js";
import { sanitizeSupplementSuggestions } from "../models/supplement-suggestions.js";
import { pruneMealPhotos } from "../models/photos.js";
import { activitySummaryOptIns } from "../models/activities.js";
export function createStorageService(ctx) {
  const { $, goals, measurementsFromEntries, renderAll, sanitizeCustomDishes, sanitizeDay, sanitizeMeasurements, sanitizeRuns } = ctx;
  // Storage adapter: the only platform-specific code in the app.
  //   1. Claude artifact persistent storage (window.storage, shared=false so
  //      each user's data is private to their own Claude account)
  //   2. Browser localStorage (local preview / Muse static space)
  //   3. In-memory fallback (data lasts for the session only)
  // A Muse fullstack space replaces this adapter with its own sandbox
  // database — see ONBOARDING-MUSE.md. Everything above/below is shared.
  const STORAGE_KEY = "daily-accountability-v1";
  const LEGACY_KEY = "daily-accountability-demo-v1"; // pre-restructure local data
  const memoryStore = new Map();

  function localStorageWorks() {
    try {
      const k = "__dat_probe__";
      localStorage.setItem(k, "1"); localStorage.removeItem(k);
      return true;
    } catch { return false; }
  }
  const claudeStorage = () =>
    (typeof window !== "undefined" && window.storage
      && typeof window.storage.get === "function"
      && typeof window.storage.set === "function") ? window.storage : null;

  const storage = {
    get backend() {
      if (claudeStorage()) return "claude";
      if (localStorageWorks()) return "browser";
      return "memory";
    },
    get label() {
      return { claude: "your Claude account", browser: "this browser on this device",
               memory: "this session only" }[this.backend];
    },
    async get(key) {
      const cs = claudeStorage();
      if (cs) {
        try {
          const result = await cs.get(key, false);
          if (result && typeof result.value === "string") return result.value;
          if (result && result.value != null) return JSON.stringify(result.value);
        } catch { /* fall through to browser storage */ }
      }
      try {
        const v = localStorage.getItem(key);
        if (v != null) return v;
      } catch { /* fall through to memory */ }
      return memoryStore.has(key) ? memoryStore.get(key) : null;
    },
    async set(key, value) {
      const cs = claudeStorage();
      if (cs) {
        try { await cs.set(key, value, false); return; }
        catch { /* fall through to browser storage */ }
      }
      try { localStorage.setItem(key, value); return; }
      catch (e) {
        // Quota exceeded (e.g. too many stored meal photos) must surface
        // as a clear save error, not a silent fall back to memory that
        // loses everything on reload.
        if (e && (e.name === "QuotaExceededError" || e.code === 22 || e.code === 1014))
          throw new Error("storage is full — remove some meal photos or old data, then save again");
        /* otherwise fall through to memory */
      }
      memoryStore.set(key, value);
    },
    async delete(key) {
      const cs = claudeStorage();
      if (cs && typeof cs.delete === "function") {
        try { await cs.delete(key, false); } catch { /* keep clearing below */ }
      }
      try { localStorage.removeItem(key); } catch { /* ignore */ }
      memoryStore.delete(key);
    },
  };

  function sanitizeSettings(raw) {
    const base = structuredClone(DEFAULT_SETTINGS);
    if (!raw || typeof raw !== "object") return base;
    return {
      // Legacy keys from before the coach -> buddy rename still load.
      buddyWhatsapp: String(raw.buddyWhatsapp ?? raw.coachWhatsapp ?? "").slice(0, 20),
      buddyEmail: String(raw.buddyEmail ?? raw.coachEmail ?? "").slice(0, 120),
      customDishes: sanitizeCustomDishes(raw.customDishes),
      supplementStrengths: sanitizeSupplementStrengths(raw.supplementStrengths),
      customSupplements: sanitizeCustomSupplements(raw.customSupplements),
      supplementSchedule: sanitizeSupplementSchedule(raw.supplementSchedule),
      dishCorrections: Array.isArray(raw.dishCorrections)
        ? raw.dishCorrections.slice(0, 100).filter((c) => c && typeof c === "object")
            .map((c) => ({ entered: String(c.entered ?? "").slice(0, 80),
                           matched: String(c.matched ?? "").slice(0, 80),
                           date: /^\d{4}-\d{2}-\d{2}$/.test(c.date ?? "") ? c.date : null }))
            .filter((c) => c.entered)
        : [],
      onboarded: raw.onboarded === true,
      milestoneNotifications: raw.milestoneNotifications !== false,
      includeMeasurementsInSummary: raw.includeMeasurementsInSummary === true,
      // Per-activity opt-ins (all default off); legacy includeRunsInSummary
      // migrates to the Run opt-in only, never Walk/Cycling.
      includeActivitiesInSummary: activitySummaryOptIns(raw),
      includeRunsInSummary: activitySummaryOptIns(raw).run,
      autoClearMealPhotosDaily: raw.autoClearMealPhotosDaily === true,
      measurementUnit: raw.measurementUnit === "inches" ? "inches" : "cm",
      goals: { ...base.goals, ...(raw.goals && typeof raw.goals === "object" ? raw.goals : {}) },
    };
  }
  async function loadState() {
    try {
      let text = await storage.get(STORAGE_KEY);
      if (text == null) text = await storage.get(LEGACY_KEY); // migrate old local data
      const raw = JSON.parse(text || "{}");
      ctx.state.settings = sanitizeSettings(raw.settings);
      ctx.state.entries = new Map(Object.entries(raw.entries || {})
        .filter(([k]) => /^\d{4}-\d{2}-\d{2}$/.test(k))
        .map(([k, v]) => [k, sanitizeDay(v)]));
      ctx.state.measurements = sanitizeMeasurements(raw.measurements);
      if (!ctx.state.measurements.length) ctx.state.measurements = measurementsFromEntries(); // legacy body fields
      ctx.state.runs = sanitizeRuns(raw.runs);
      ctx.state.bloodWork = sanitizeBloodWork(raw.bloodWork);
      ctx.state.bloodWork.suggestions = sanitizeSupplementSuggestions(ctx.state.bloodWork.suggestions);
      // Meal-photo retention: 7-day auto-delete always, previous days too
      // when end-of-day auto-clear is on. Logged dishes remain.
      const pruned = pruneMealPhotos(ctx.state.entries, {
        now: new Date(), todayKey: ctx.todayKey ? ctx.todayKey() : null,
        autoClearDaily: ctx.state.settings.autoClearMealPhotosDaily === true });
      if (pruned > 0) { try { await persist(); } catch { /* pruned again next load */ } }
    } catch { ctx.state.settings = structuredClone(DEFAULT_SETTINGS); ctx.state.entries = new Map(); ctx.state.measurements = []; ctx.state.runs = []; ctx.state.bloodWork = emptyBloodWork(); }
  }
  async function persist() {
    await storage.set(STORAGE_KEY,
      JSON.stringify({ version: 6, settings: ctx.state.settings, entries: Object.fromEntries(ctx.state.entries), measurements: ctx.state.measurements, runs: ctx.state.runs, bloodWork: ctx.state.bloodWork }));
  }
  async function saveSettings() { await persist(); }
  function scheduleSave() {
    $("saveStatus").textContent = "Saving…";
    clearTimeout(ctx.state.saveTimer);
    ctx.state.saveTimer = setTimeout(saveDay, 600);
  }
  async function saveDay() {
    try {
      await persist();
      $("saveStatus").textContent =
        `Saved in ${storage.label} · ${new Date().toLocaleTimeString()}`;
    } catch (e) {
      $("saveStatus").textContent = `Could not save: ${e.message}`;
    }
  }
  function changed() { renderAll(); scheduleSave(); }
  return { localStorageWorks, sanitizeSettings, loadState, persist, saveSettings, scheduleSave, saveDay, changed, STORAGE_KEY, LEGACY_KEY, memoryStore, claudeStorage, storage };
}
