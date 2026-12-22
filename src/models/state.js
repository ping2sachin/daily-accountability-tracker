// Model: the single mutable application state. Controllers mutate it,
// views render from it, services compute over it. No DOM, no storage here.
import { DEFAULT_SETTINGS } from "./constants.js";
import { emptyBloodWork } from "./bloodwork.js";

export function createState(today) {
  return {
    settings: structuredClone(DEFAULT_SETTINGS),
    entries: new Map(),        // "YYYY-MM-DD" -> day data object
    measurements: [],          // weekly body entries, sorted by date
    runs: [],                  // finished activities (run/walk/cycling, GPS/manual; legacy key), sorted by startedAt
    bloodWork: emptyBloodWork(), // private lab reports (Lab tab); never in buddy summary
    selectedDate: today,
    saveTimer: null,
    analysisTab: "day",        // "day" | "week" | "month" | "body" | "run" (Activity) (Lab is top-level)
    analysisMonth: null,       // "YYYY-MM", defaults to selected day's month
  };
}
