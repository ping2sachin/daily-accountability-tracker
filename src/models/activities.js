// Activity model: Run / Walk / Cycling GPS + manual activities.
// Pure model code (no DOM, no storage): type definitions, per-activity GPS
// filtering thresholds, MET-based calorie estimates, sanitising/migration
// of saved activities, buddy-summary opt-ins and the movement/steps policy.
// Activities are stored in the legacy `runs` list in the storage blob so
// older backups load unchanged; every entry now carries a `type`, and
// entries saved before Walk/Cycling existed migrate to type "run".
// Route coordinates are private: they live only in the user's own
// sandbox/browser and never enter buddy summaries, CSV or analysis prompts.

export const ACTIVITY_TYPES = ["run", "walk", "cycling"];

export const ACTIVITY_DEFS = {
  run: {
    type: "run", label: "Run", emoji: "🏃", workoutType: "running",
    metric: "pace", // min/km
    // GPS jump filter: fixes implying faster than this are teleports.
    maxJumpSpeedMps: 12, // 43.2 km/h — beyond any human run
    movingSpeedMps: 0.5, minSegmentM: 2,
  },
  walk: {
    type: "walk", label: "Walk", emoji: "🚶", workoutType: "walking",
    metric: "pace",
    maxJumpSpeedMps: 6, // 21.6 km/h — fast walk / slow jog ceiling
    movingSpeedMps: 0.4, minSegmentM: 2,
  },
  cycling: {
    type: "cycling", label: "Cycling", emoji: "🚴", workoutType: "cycling",
    metric: "speed", // km/h
    maxJumpSpeedMps: 25, // 90 km/h — steep-descent ceiling
    movingSpeedMps: 1.0, minSegmentM: 5,
  },
};

const TYPE_ALIASES = {
  run: "run", running: "run", jog: "run", jogging: "run",
  walk: "walk", walking: "walk", hike: "walk", hiking: "walk",
  cycling: "cycling", cycle: "cycling", bike: "cycling",
  biking: "cycling", bicycle: "cycling", ride: "cycling",
};

// Unknown/missing type (every pre-Walk/Cycling saved run) migrates to "run".
export function sanitizeActivityType(raw) {
  return TYPE_ALIASES[String(raw ?? "").trim().toLowerCase()] || "run";
}
export const activityDef = (type) => ACTIVITY_DEFS[sanitizeActivityType(type)];

// ---------------------------------------------------------- GPS filtering
// A fix is a jump/teleport when the implied speed from the last accepted
// point exceeds the activity's ceiling. Thresholds differ per activity so
// a genuine cycling descent is kept while the same jump during a walk is
// rejected as GPS error.
export function isGpsJump(type, distM, dtSec) {
  if (!(dtSec > 0) || !(distM >= 0)) return false;
  return distM / dtSec > activityDef(type).maxJumpSpeedMps;
}
export const gpsFilterThresholds = () => Object.fromEntries(
  ACTIVITY_TYPES.map((t) => [t, { ...ACTIVITY_DEFS[t] }]));

// ------------------------------------------------------------- pace/speed
export const paceSecPerKm = (distanceM, durationSec) =>
  distanceM >= 50 && durationSec > 0 ? durationSec / (distanceM / 1000) : null;
export const speedKmh = (distanceM, durationSec) =>
  distanceM >= 50 && durationSec > 0 ? (distanceM / 1000) / (durationSec / 3600) : null;
export const fmtSpeedKmh = (kmh) =>
  kmh == null || !Number.isFinite(kmh) ? "–" : kmh.toFixed(1);

// ------------------------------------------------- calories (MET estimate)
// Rough estimate only, always labelled as such in the UI: kcal ≈
// MET × body weight (kg) × moving hours, with the MET picked from the
// activity's average speed band (Compendium of Physical Activities style
// values). When no weight is known a 70 kg assumption is used and flagged.
export const DEFAULT_WEIGHT_KG = 70;
function metForSpeed(type, kmh) {
  const bands = {
    walk: [[4, 2.8], [5.5, 3.5], [Infinity, 4.3]],
    run: [[8, 8.3], [10, 9.8], [12, 11.0], [Infinity, 12.5]],
    cycling: [[16, 6.8], [19, 8.0], [22, 10.0], [Infinity, 12.0]],
  }[sanitizeActivityType(type)];
  return bands.find(([limit]) => kmh < limit)[1];
}
export function estimateActivityCalories({ type, distanceM, movingSec,
                                           durationSec, weightKg } = {}) {
  const sec = movingSec > 0 ? movingSec : durationSec;
  if (!(distanceM > 0) || !(sec > 0)) return null;
  const assumedWeight = !(weightKg >= 20 && weightKg <= 400);
  const kg = assumedWeight ? DEFAULT_WEIGHT_KG : weightKg;
  const met = metForSpeed(type, speedKmh(distanceM, sec) ?? 0);
  return {
    kcal: Math.round(met * kg * (sec / 3600)),
    met, weightKg: kg, assumedWeight,
    label: "rough MET-based estimate, not measured",
  };
}

// ------------------------------------------------------- buddy opt-ins
// Per-activity consent, ALL default OFF. The legacy single
// includeRunsInSummary flag migrates to the Run opt-in only — it never
// silently opts Walk or Cycling in.
export function activitySummaryOptIns(settings = {}) {
  const raw = settings.includeActivitiesInSummary;
  const opt = (v) => v === true;
  return {
    run: opt(raw?.run) || settings.includeRunsInSummary === true,
    walk: opt(raw?.walk),
    cycling: opt(raw?.cycling),
  };
}
export const defaultActivityOptIns = () =>
  ({ run: false, walk: false, cycling: false });

// ------------------------------------------------- movement/steps policy
// Activities NEVER write to the day's step count: walk/run steps are
// already in the phone's step total when it syncs (adding them again
// would double-count), and cycling is not steps at all. Steps stay a
// separate manual/Apple Health value, and a manual step entry is never
// overwritten by a sync (see applyHealthSteps in the activity controller).
export const activityCountsTowardSteps = () => false;

const round = (v, d = 0) => { const f = 10 ** d; return Math.round(v * f) / f; };
export function downsampleRoute(points, max = 500) {
  if (!Array.isArray(points) || points.length <= max) return [...(points || [])];
  const out = [], step = (points.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)]);
  return out;
}

// Sanitise one saved activity (GPS, manual or health). Legacy runs without
// a type migrate to type "run"; unknown types also fall back to "run".
export function sanitizeActivity(raw) {
  if (!raw || typeof raw !== "object") return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw.date || "") ? raw.date : null;
  const distanceM = Number.isFinite(+raw.distanceM) ? +raw.distanceM : NaN;
  const durationSec = Number.isFinite(+raw.durationSec) ? +raw.durationSec : NaN;
  if (!date || !(distanceM > 0) || distanceM > 500000
      || !(durationSec > 0) || durationSec > 86400) return null;
  const type = sanitizeActivityType(raw.type ?? raw.activityType);
  const movingSec = Number.isFinite(+raw.movingSec) && +raw.movingSec > 0
    ? Math.min(round(+raw.movingSec, 1), round(durationSec, 1))
    : round(durationSec, 1);
  const route = downsampleRoute((Array.isArray(raw.route) ? raw.route : [])
    .filter((p) => p && Number.isFinite(+p.lat) && Number.isFinite(+p.lon)
      && Math.abs(+p.lat) <= 90 && Math.abs(+p.lon) <= 180)
    .map((p) => ({ lat: round(+p.lat, 6), lon: round(+p.lon, 6),
                   ...(Number.isFinite(+p.t) ? { t: Math.round(+p.t) } : {}) })), 1000);
  const splits = (Array.isArray(raw.splits) ? raw.splits : [])
    .filter((s) => Number.isFinite(+s) && +s > 0 && +s < 3600).slice(0, 200)
    .map((s) => round(+s, 1));
  const hr = (v) => v != null && Number.isFinite(+v) && +v >= 30 && +v <= 230
    ? Math.round(+v) : null;
  const hrAvgBpm = hr(raw.hrAvgBpm), hrMaxBpm = hr(raw.hrMaxBpm);
  const est = estimateActivityCalories({ type, distanceM, movingSec,
                                         weightKg: raw.weightKg });
  const caloriesKcal = Number.isFinite(+raw.caloriesKcal)
      && +raw.caloriesKcal > 0 && +raw.caloriesKcal <= 20000
    ? Math.round(+raw.caloriesKcal) : (est?.kcal ?? null);
  return {
    id: String(raw.id || `${type}-${date}-${Math.round(distanceM)}-${Math.round(durationSec)}`).slice(0, 80),
    type, date,
    startedAt: typeof raw.startedAt === "string" ? raw.startedAt.slice(0, 40) : `${date}T12:00:00`,
    distanceM: round(distanceM, 1), durationSec: round(durationSec, 1), movingSec,
    splits, route,
    source: ["gps", "manual", "health"].includes(raw.source) ? raw.source : "manual",
    hrAvgBpm, hrMaxBpm,
    // "manual" HR is never overwritten by an Apple Health attach.
    hrSource: hrAvgBpm == null && hrMaxBpm == null ? null
      : raw.hrSource === "health" ? "health" : "manual",
    caloriesKcal, // rough MET estimate (labelled wherever shown)
    calorieMet: est?.met ?? null,
    calorieWeightKg: est?.weightKg ?? null,
    calorieWeightAssumed: est?.assumedWeight ?? false,
    notes: String(raw.notes ?? "").slice(0, 300),
  };
}
export function sanitizeActivities(raw) {
  if (!Array.isArray(raw)) return [];
  const byId = new Map();
  for (const item of raw.slice(0, 2000)) {
    const a = sanitizeActivity(item);
    if (a) byId.set(a.id, a);
  }
  return [...byId.values()].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

// Mirror a day's activities into its workout chips/km fields. Steps are
// deliberately untouched (see policy above): cycling is not steps and
// walk/run steps must not be double-counted.
export function syncDayWorkoutFromActivities(day, activitiesForDay) {
  if (!day?.workout) return day;
  const kmField = { run: "runKm", walk: "walkKm", cycling: "cyclingKm" };
  for (const type of ACTIVITY_TYPES) {
    const list = (activitiesForDay || []).filter((a) => a.type === type);
    if (!list.length) continue;
    const workoutType = ACTIVITY_DEFS[type].workoutType;
    if (!day.workout.types.includes(workoutType)) day.workout.types.push(workoutType);
    day.workout[kmField[type]] =
      round(list.reduce((s, a) => s + a.distanceM, 0) / 1000, 2);
  }
  return day;
}
