// Model: the single mutable application state. Controllers mutate it,
// views render from it, services compute over it. No DOM, no storage here.
import { DEFAULT_SETTINGS } from "./constants.js";

export function createState(today) {
  return {
    settings: structuredClone(DEFAULT_SETTINGS),
    entries: new Map(),        // "YYYY-MM-DD" -> day data object
    measurements: [],          // weekly body entries, sorted by date
    runs: [],                  // finished runs (GPS/manual), sorted by startedAt
    selectedDate: today,
    saveTimer: null,
    analysisTab: "day",        // "day" | "week" | "month" | "body" | "run"
    analysisMonth: null,       // "YYYY-MM", defaults to selected day's month
  };
}
