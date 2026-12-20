import { DISHES, DISH_BY_NAME, dishNutrition } from "./dishes.js";

// Daily Accountability Tracker — platform-native, no backend, no login.
// This same code runs inside a Claude artifact, as the reference build for a
// Muse space, or as a plain local page. All private data (entries,
// settings, custom dishes) stays in the user's own Claude/Muse sandbox or
// browser via the storage adapter below. See README.md / SPEC.md.

// ------------------------------------------------------------------ state
const DEFAULT_SETTINGS = {
  buddyWhatsapp: "", buddyEmail: "", customDishes: [], onboarded: false,
  milestoneNotifications: true, // Muse reads this to offer milestone check-ins
  includeMeasurementsInSummary: false, // consent: measurements in buddy summary ONLY if ticked
  measurementUnit: "cm", // "cm" | "inches" — display only; stored in cm
  goals: { stepsGoal: 5000, hotWaterGoal: 2, breaksGoal: 10, targetWeightKg: null, reference: "male" },
};
let settings = structuredClone(DEFAULT_SETTINGS);
let entries = new Map();          // "YYYY-MM-DD" -> day data object
let measurements = [];            // weekly body entries, sorted by date (see below)
let measureEditDate = null;       // date being edited in Analyse > Body, or null = new
let selectedDate = todayKey();
let saveTimer = null;

const MEALS = [
  { id: "breakfast", label: "Breakfast", defaultTime: "08:00",
    chips: ["Oats porridge", "Oats upma", "Cut fruits", "Coffee / tea with Sugarfree Gold", "Protein shake"] },
  { id: "middaySnack", label: "Midday snack", defaultTime: "11:00", optional: true,
    chips: ["Fruit", "Buttermilk", "Roasted chana", "Coffee / tea with Sugarfree Gold", "Protein shake"] },
  { id: "lunch", label: "Lunch", defaultTime: "13:30",
    chips: ["Sautéed vegetables", "Jowar roti + coconut chutney", "Jowar roti + sabzi", "Curd rice (sautéed)", "Protein shake"] },
  { id: "eveningSnack", label: "Evening snack", defaultTime: "17:00", optional: true,
    chips: ["Sprouts", "Roasted makhana", "Coffee / tea with Sugarfree Gold", "Protein shake"] },
  { id: "dinner", label: "Dinner", defaultTime: "20:00",
    chips: ["Akki roti + coconut chutney", "Akki roti + sabzi", "Tomato soup", "Protein shake"] },
];

// Quick chips mapped to dish-database entries for nutrition estimates.
const CHIP_DISHES = {
  "Oats porridge": [["Oats porridge", 1]], "Oats upma": [["Oats upma", 1]],
  "Cut fruits": [["Cut fruits", 1]], "Fruit": [["Cut fruits", 1]],
  "Coffee / tea with Sugarfree Gold": [["Coffee with milk (sugar-free)", 1]],
  "Protein shake": [["Protein shake", 1]], "Buttermilk": [["Buttermilk", 1]],
  "Roasted chana": [["Roasted chana", 1]], "Sprouts": [["Sprouts salad", 1]],
  "Roasted makhana": [["Roasted makhana", 1]], "Tomato soup": [["Tomato soup", 1]],
  "Jowar roti + coconut chutney": [["Coconut chutney", 1]],
  "Jowar roti + sabzi": [["Sabzi (generic)", 1]],
  "Curd rice (sautéed)": [["Curd rice (sautéed)", 1]],
  "Sautéed vegetables": [["Sautéed vegetables", 1]],
  "Akki roti + coconut chutney": [["Coconut chutney", 1]],
  "Akki roti + sabzi": [["Sabzi (generic)", 1]],
};

const REFERENCES = {
  male:   { kcal: 2100, protein: 60, carbs: 300, fat: 65, fibre: 30, iron: 19, calcium: 1000, vitC: 80, b12: 2.2, b6: 1.9, caffeine: 400, glLimit: 100 },
  female: { kcal: 1700, protein: 55, carbs: 240, fat: 55, fibre: 25, iron: 29, calcium: 1000, vitC: 65, b12: 2.2, b6: 1.9, caffeine: 400, glLimit: 80 },
};

// ------------------------------------------------------------------ utils
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const round = (v, d = 0) => { const f = 10 ** d; return Math.round(v * f) / f; };

function todayKey() { return dateKey(new Date()); }
function dateKey(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function addDays(key, n) {
  const d = new Date(`${key}T12:00:00`); d.setDate(d.getDate() + n); return dateKey(d);
}
function prettyDate(key) {
  return new Date(`${key}T12:00:00`).toLocaleDateString(undefined,
    { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}
function download(filename, text, type = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ------------------------------------------------------------------ day model
function emptyMeal(def) {
  return { chips: [], dishes: [], notes: "", time: def.defaultTime, rotis: 0, katoris: 0 };
}
function emptyDay() {
  const meals = {}; for (const m of MEALS) meals[m.id] = emptyMeal(m);
  return {
    hotWater: 0, jeeraWater: false, airFriedVeggies: false, meals, steps: 0,
    workout: { types: [], runKm: null, burpees: 0, notes: "" },
    calfRaises: 0, eyeBlinking: 0, supplements: false, soakedNuts: false,
    neuroMints: 0, nightDetox: false, meditation: false, yogaNidra: false,
    body: { weightKg: null, waistCm: null, hipsCm: null, chestCm: null, armsCm: null, thighsCm: null },
    mood: null,
  };
}
// Coerce imported/loaded data into the expected shape (never trust raw JSON).
function sanitizeDay(raw) {
  const day = emptyDay();
  if (!raw || typeof raw !== "object") return day;
  const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
  const bool = (v) => v === true;
  day.hotWater = num(raw.hotWater); day.jeeraWater = bool(raw.jeeraWater);
  day.steps = num(raw.steps); day.calfRaises = num(raw.calfRaises);
  day.eyeBlinking = num(raw.eyeBlinking); day.supplements = bool(raw.supplements);
  day.soakedNuts = bool(raw.soakedNuts); day.neuroMints = num(raw.neuroMints);
  day.nightDetox = bool(raw.nightDetox); day.meditation = bool(raw.meditation);
  day.yogaNidra = bool(raw.yogaNidra);
  day.mood = ["😞", "😐", "🙂", "😄"].includes(raw.mood) ? raw.mood : null;
  if (raw.workout && typeof raw.workout === "object") {
    day.workout.types = Array.isArray(raw.workout.types)
      ? raw.workout.types.filter((t) => ["running", "functional", "strength", "burpees"].includes(t)) : [];
    day.workout.runKm = Number.isFinite(+raw.workout.runKm) && raw.workout.runKm != null ? +raw.workout.runKm : null;
    day.workout.burpees = num(raw.workout.burpees);
    day.workout.notes = String(raw.workout.notes ?? "").slice(0, 500);
  }
  if (raw.body && typeof raw.body === "object") {
    for (const k of Object.keys(day.body)) {
      const v = raw.body[k];
      day.body[k] = v != null && Number.isFinite(+v) ? +v : null;
    }
  }
  for (const def of MEALS) {
    const m = raw.meals?.[def.id]; if (!m || typeof m !== "object") continue;
    const meal = day.meals[def.id];
    meal.chips = Array.isArray(m.chips) ? m.chips.filter((c) => def.chips.includes(c)) : [];
    meal.dishes = Array.isArray(m.dishes) ? m.dishes
      .filter((d) => d && dishByName(d.name))
      .map((d) => ({ name: dishByName(d.name).name,
                     servings: Math.max(0.5, Math.min(10, num(d.servings, 1))) })) : [];
    meal.notes = String(m.notes ?? "").slice(0, 500);
    meal.time = /^\d{2}:\d{2}$/.test(m.time) ? m.time : def.defaultTime;
    meal.rotis = num(m.rotis); meal.katoris = num(m.katoris);
  }
  // Air-fried veggies replaced sautéed vegetables as the mandatory pre-lunch
  // item; map the old lunch.sauteedVeg flag onto it so past entries keep
  // their lunch completion instead of dropping to partial.
  day.airFriedVeggies = bool(raw.airFriedVeggies)
    || bool(raw.meals?.lunch?.airFriedVeggies)
    || bool(raw.meals?.lunch?.sauteedVeg);
  return day;
}
function getDay(key) {
  if (!entries.has(key)) {
    const day = emptyDay();
    // Carry body measurements forward from the most recent earlier entry.
    const prev = [...entries.keys()].filter((k) => k < key).sort().pop();
    if (prev) day.body = { ...entries.get(prev).body };
    entries.set(key, day);
  }
  return entries.get(key);
}
const day = () => getDay(selectedDate);
const goals = () => settings.goals;

// ---------------------------------------------------------- custom dishes
// User-created dishes live in settings.customDishes and persist through the
// storage adapter with the rest of the settings.
function sanitizeCustomDishes(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set(); const out = [];
  for (const d of raw.slice(0, 200)) {
    if (!d || typeof d !== "object") continue;
    const name = String(d.name ?? "").trim().slice(0, 80);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const num = (v, max) => Math.max(0, Math.min(max, Number.isFinite(+v) ? +v : 0));
    out.push({
      name, serving: String(d.serving ?? "1 serving").trim().slice(0, 40) || "1 serving",
      kcal: num(d.kcal, 5000), protein: num(d.protein, 500), carbs: num(d.carbs, 1000),
      fat: num(d.fat, 500), fibre: num(d.fibre, 200), gl: num(d.gl, 300),
      category: ["veg","dal","grain","dairy","egg","meat","fruit","nut","snack","sweet","drink"]
        .includes(d.category) ? d.category : "veg",
      aliases: "custom my dish", custom: true,
    });
  }
  return out;
}
const allDishes = () => [...(settings.customDishes || []), ...DISHES];
function dishByName(name) {
  const key = String(name ?? "").toLowerCase();
  return (settings.customDishes || []).find((d) => d.name.toLowerCase() === key)
    || DISH_BY_NAME.get(key) || null;
}
// Accent-insensitive search with common spelling synonyms, ranked so exact /
// starts-with / word matches come first (e.g. "oats" lists every oats dish,
// "upma" also finds uppittu/poha varieties).
const SEARCH_SYNONYMS = {
  upma: ["upma", "uppittu", "poha", "avalakki"], uppittu: ["uppittu", "upma"],
  poha: ["poha", "avalakki", "uppittu"], avalakki: ["avalakki", "poha"],
  chilla: ["cheela", "chilla"], cheela: ["cheela", "chilla"],
  roti: ["roti", "rotti", "chapati"], rotti: ["rotti", "roti"],
  south: ["idli", "dosa", "pongal", "bath", "kuzhambu", "poriyal", "avial", "kootu",
          "appam", "puttu", "vada", "uttapam", "paddu", "uppittu", "rasam", "sambar", "thali"],
};
const normalizeText = (v) => String(v ?? "").toLowerCase()
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
function searchDishes(query, limit = 25) {
  const q = normalizeText(query).trim();
  if (q.length < 2) return [];
  const terms = [...new Set([q, ...(SEARCH_SYNONYMS[q] || [])])];
  const scored = [];
  for (const dish of allDishes()) {
    const name = normalizeText(dish.name);
    const hay = `${name} ${normalizeText(dish.aliases || "")} ${dish.category}`;
    let score = -1;
    for (const term of terms) {
      if (name === term) score = Math.max(score, 100);
      else if (name.startsWith(term)) score = Math.max(score, 80);
      else if (name.split(/[^a-z0-9]+/).some((w) => w.startsWith(term))) score = Math.max(score, 60);
      else if (name.includes(term)) score = Math.max(score, 40);
      else if (hay.includes(term)) score = Math.max(score, 20);
    }
    if (score >= 0) scored.push({ dish, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.dish.name.localeCompare(b.dish.name))
    .slice(0, limit).map((x) => x.dish);
}

// ------------------------------------------------------------------ scoring
function mealHasFood(meal) { return meal.chips.length > 0 || meal.dishes.length > 0; }
// Lunch is one of the 9 required items, split in half: mandatory air-fried
// veggies before lunch (0.5) + a lunch main (0.5). Sautéed vegetables and a
// protein shake are sides/extras, so neither counts as the main on its own.
function lunchHasMain(meal) {
  return meal.chips.some((c) => c !== "Protein shake" && c !== "Sautéed vegetables")
    || meal.dishes.some((d) => !/^(air fried vegetables|sautéed vegetables)$/i.test(d.name))
    || meal.rotis > 0;
}
function lunchScore(d) {
  return (d.airFriedVeggies ? 0.5 : 0) + (lunchHasMain(d.meals.lunch) ? 0.5 : 0);
}
function requiredScores(d) {
  const g = goals();
  return [
    { id: "hotWater", label: "Hot water", score: clamp01(d.hotWater / (g.hotWaterGoal || 2)) },
    { id: "jeera", label: "Jeera water", score: d.jeeraWater ? 1 : 0 },
    { id: "breakfast", label: "Breakfast", score: mealHasFood(d.meals.breakfast) ? 1 : 0 },
    { id: "lunch", label: "Lunch", score: lunchScore(d) },
    { id: "dinner", label: "Dinner", score: mealHasFood(d.meals.dinner) ? 1 : 0 },
    { id: "steps", label: "Steps", score: clamp01(d.steps / (g.stepsGoal || 5000)) },
    { id: "nightDetox", label: "Night detox", score: d.nightDetox ? 1 : 0 },
    { id: "meditation", label: "Meditation", score: d.meditation ? 1 : 0 },
    { id: "yogaNidra", label: "Yoga Nidra", score: d.yogaNidra ? 1 : 0 },
  ];
}
function completion(d) {
  const scores = requiredScores(d);
  const pct = Math.round((scores.reduce((s, x) => s + x.score, 0) / scores.length) * 100);
  const done = scores.filter((x) => x.score >= 1).length;
  return { pct, done, total: scores.length, scores };
}
function streakAndWeek() {
  let streak = 0;
  for (let i = 0; ; i++) {
    const key = addDays(todayKey(), -i);
    const d = entries.get(key);
    if (d && completion(d).pct >= 80) streak++;
    else if (i === 0) continue; // today still in progress
    else break;
    if (i > 365) break;
  }
  let sum = 0, counted = 0;
  for (let i = 0; i < 7; i++) {
    const d = entries.get(addDays(todayKey(), -i));
    if (d) { sum += completion(d).pct; counted++; }
  }
  return { streak, weekScore: counted ? Math.round(sum / counted) : 0 };
}

// ------------------------------------------------------------------ nutrition
const NUTRIENTS = ["kcal", "protein", "carbs", "fat", "fibre", "gl", "iron", "calcium", "vitC", "b12", "b6", "caffeine"];
const zeroNutrition = () => Object.fromEntries(NUTRIENTS.map((n) => [n, 0]));
function addNutrition(acc, n) { for (const k of NUTRIENTS) acc[k] += n[k] || 0; return acc; }

function mealNutrition(meal, mealId, includeAirFriedVeggies = false) {
  const total = zeroNutrition();
  for (const chip of meal.chips)
    for (const [name, servings] of CHIP_DISHES[chip] || []) {
      const dish = dishByName(name);
      if (dish) addNutrition(total, dishNutrition(dish, servings));
    }
  for (const { name, servings } of meal.dishes) {
    const dish = dishByName(name);
    if (dish) addNutrition(total, dishNutrition(dish, servings));
  }
  if (includeAirFriedVeggies
      && !meal.dishes.some((d) => /^air fried vegetables$/i.test(d.name)))
    addNutrition(total, dishNutrition(dishByName("air fried vegetables"), 1));
  if (meal.rotis > 0) {
    const rotiName = mealId === "lunch" ? "jowar roti" : mealId === "dinner" ? "akki roti" : "wheat roti / chapati";
    addNutrition(total, dishNutrition(dishByName(rotiName), meal.rotis));
  }
  if (meal.katoris > 0)
    addNutrition(total, dishNutrition(dishByName("coconut chutney"), meal.katoris));
  return total;
}
function dayNutrition(d) {
  const perMeal = {}; const total = zeroNutrition();
  for (const def of MEALS) {
    perMeal[def.id] = mealNutrition(d.meals[def.id], def.id, def.id === "lunch" && d.airFriedVeggies);
    addNutrition(total, perMeal[def.id]);
  }
  if (d.neuroMints > 0) { // macros/micros only; never in WhatsApp summary
    addNutrition(total, { kcal: 6.5 * d.neuroMints, protein: 0.17 * d.neuroMints,
      carbs: 1.37 * d.neuroMints, fat: 0.04 * d.neuroMints, fibre: 0, gl: 0.5 * d.neuroMints,
      iron: 0, calcium: 0, vitC: 0, b12: 2.2 * d.neuroMints, b6: 0.7 * d.neuroMints,
      caffeine: 40 * d.neuroMints });
  }
  return { perMeal, total };
}
function glRating(gl) {
  const limit = REFERENCES[goals().reference]?.glLimit ?? 100;
  const scaled = gl / (limit / 100);
  return scaled < 10 ? "low" : scaled < 20 ? "medium" : "high";
}

// ------------------------------------------------------------------ storage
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
    catch { /* fall through to memory */ }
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
    onboarded: raw.onboarded === true,
    milestoneNotifications: raw.milestoneNotifications !== false,
    includeMeasurementsInSummary: raw.includeMeasurementsInSummary === true,
    measurementUnit: raw.measurementUnit === "inches" ? "inches" : "cm",
    goals: { ...base.goals, ...(raw.goals && typeof raw.goals === "object" ? raw.goals : {}) },
  };
}
async function loadState() {
  try {
    let text = await storage.get(STORAGE_KEY);
    if (text == null) text = await storage.get(LEGACY_KEY); // migrate old local data
    const raw = JSON.parse(text || "{}");
    settings = sanitizeSettings(raw.settings);
    entries = new Map(Object.entries(raw.entries || {})
      .filter(([k]) => /^\d{4}-\d{2}-\d{2}$/.test(k))
      .map(([k, v]) => [k, sanitizeDay(v)]));
    measurements = sanitizeMeasurements(raw.measurements);
    if (!measurements.length) measurements = measurementsFromEntries(); // legacy body fields
  } catch { settings = structuredClone(DEFAULT_SETTINGS); entries = new Map(); measurements = []; }
}
async function persist() {
  await storage.set(STORAGE_KEY,
    JSON.stringify({ version: 2, settings, entries: Object.fromEntries(entries), measurements }));
}
async function saveSettings() { await persist(); }
function scheduleSave() {
  $("saveStatus").textContent = "Saving…";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveDay, 600);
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

// ------------------------------------------------------------------ init
async function init() {
  bindStaticEvents();
  await loadState();
  $("storageStatus").textContent = `Private · saved in ${storage.label}`;
  $("welcomeCard").classList.toggle("hidden", settings.onboarded);
  showApp();
}
function showApp() {
  $("appView").classList.remove("hidden");
  fillSettingsForm(); renderAll();
}

// ------------------------------------------------------------------ rendering
function renderAll() {
  $("datePicker").value = selectedDate;
  $("datePicker").max = todayKey();
  const isPast = selectedDate < todayKey();
  $("pastDayTag").classList.toggle("hidden", !isPast);
  $("todayBtn").classList.toggle("hidden", !isPast);
  renderWeekStrip(); renderProgress(); renderChecklist(); renderDashboard();
  const preview = $("summaryPreview");
  if (preview) preview.textContent = buildSummary();
  syncMeasurementCheckbox();
}
function renderWeekStrip() {
  const strip = $("weekStrip"); strip.innerHTML = "";
  for (let i = 6; i >= 0; i--) {
    const key = addDays(todayKey(), -i);
    const d = entries.get(key);
    const pct = d ? completion(d).pct : null;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "week-day" + (key === selectedDate ? " selected" : "") +
      (pct == null ? "" : pct >= 80 ? " good" : pct >= 40 ? " mid" : " low");
    const label = new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { weekday: "narrow" });
    btn.innerHTML = `${esc(label)} ${key.slice(8)}<span class="pct">${pct == null ? "–" : pct + "%"}</span>`;
    btn.onclick = () => { selectedDate = key; renderAll(); };
    strip.appendChild(btn);
  }
}
function renderProgress() {
  const { pct, done, total } = completion(day());
  $("dayTitle").textContent = selectedDate === todayKey() ? "Today" : prettyDate(selectedDate);
  $("progressText").textContent =
    `${done} of ${total} goals done${selectedDate === todayKey() ? "" : ` · ${prettyDate(selectedDate)}`}`;
  $("progressPct").textContent = `${pct}%`;
  const ring = $("progressRing");
  if (ring) {
    const circumference = 2 * Math.PI * 52;
    ring.style.strokeDasharray = circumference;
    ring.style.strokeDashoffset = circumference * (1 - pct / 100);
    ring.style.stroke = pct >= 80 ? "var(--green)" : pct > 0 ? "var(--amber)" : "#c3cec4";
  }
  const { streak, weekScore } = streakAndWeek();
  $("streakText").textContent = streak > 0
    ? `🔥 ${streak}-day streak · week ${weekScore}%`
    : `Week score ${weekScore}% — hit 80% to start a streak`;
}

function tickButton(state, onClick, label) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "tick" + (state === 1 ? " done" : state > 0 ? " partial" : "");
  b.textContent = state >= 1 ? "✓" : state > 0 ? "◐" : "";
  b.setAttribute("aria-label", label); b.onclick = onClick;
  return b;
}
function counterEl(value, step, onChange, format = (v) => v, small = false) {
  const wrap = document.createElement("span"); wrap.className = "counter" + (small ? " small" : "");
  const minus = document.createElement("button"); minus.type = "button"; minus.textContent = "−";
  const val = document.createElement("span"); val.className = "value"; val.textContent = format(value);
  const plus = document.createElement("button"); plus.type = "button"; plus.textContent = "+";
  minus.setAttribute("aria-label", "Decrease"); plus.setAttribute("aria-label", "Increase");
  minus.onclick = () => onChange(Math.max(0, round(value - step, 2)));
  plus.onclick = () => onChange(round(value + step, 2));
  wrap.append(minus, val, plus);
  return wrap;
}
function itemCard(title, optional, tickState, onTick, bodyBuilder, subtitle = "") {
  const card = document.createElement("div");
  card.className = "card item" + (tickState >= 1 ? " is-done" : tickState > 0 ? " is-partial" : "")
    + (optional ? " is-optional" : "");
  card.appendChild(tickButton(tickState, onTick, title));
  const body = document.createElement("div"); body.className = "item-body";
  body.innerHTML = `<div class="item-title">${esc(title)}${optional ? ' <span class="optional">· optional</span>' : ""}</div>`
    + (subtitle ? `<div class="item-sub">${esc(subtitle)}</div>` : "");
  bodyBuilder(body);
  card.appendChild(body);
  return card;
}
function noteEl(text) { const p = document.createElement("div"); p.className = "item-note"; p.textContent = text; return p; }
function sectionTitle(text, when = "") {
  const h = document.createElement("div"); h.className = "section-head";
  h.innerHTML = `<h3>${esc(text)}</h3>${when ? `<span class="when">${esc(when)}</span>` : ""}`;
  return h;
}
function optionalGroup(label, cards) {
  const details = document.createElement("details"); details.className = "optional-group";
  const summary = document.createElement("summary"); summary.textContent = label;
  details.appendChild(summary);
  for (const card of cards) details.appendChild(card);
  return details;
}

function recentFoods(mealId) {
  const seen = []; const inMeal = new Set(day().meals[mealId].dishes.map((d) => d.name));
  const keys = [...entries.keys()].sort().reverse();
  for (const pass of [mealId, null]) {
    for (const key of keys) {
      const d = entries.get(key);
      const meals = pass ? [d.meals[pass]] : MEALS.map((m) => d.meals[m.id]);
      for (const meal of meals) for (const dish of meal.dishes)
        if (!inMeal.has(dish.name) && !seen.includes(dish.name)) seen.push(dish.name);
      if (seen.length >= 6) return seen.slice(0, 6);
    }
  }
  return seen.slice(0, 6);
}

function showCustomDishForm(container, presetName, meal) {
  container.innerHTML = "";
  const form = document.createElement("div"); form.className = "custom-dish-form";
  const field = (label, value, type = "text", step) => {
    const wrap = document.createElement("label"); wrap.textContent = label;
    const input = document.createElement("input");
    input.type = type; input.value = value; if (step) input.step = step;
    if (type === "number") { input.min = "0"; input.inputMode = "decimal"; }
    wrap.appendChild(input); form.appendChild(wrap); return input;
  };
  const name = field("Dish name", presetName);
  const serving = field("Serving (e.g. 1 katori, 2 pcs)", "1 serving");
  const kcal = field("Calories (kcal)", "", "number", "1");
  const protein = field("Protein (g)", "", "number", "0.5");
  const carbs = field("Carbs (g)", "", "number", "0.5");
  const fat = field("Fat (g, optional)", "", "number", "0.5");
  const save = document.createElement("button"); save.type = "button";
  save.className = "btn primary"; save.textContent = "Save dish & add to meal";
  const msg = document.createElement("p"); msg.className = "muted small-text";
  save.onclick = async () => {
    const dishName = name.value.trim();
    if (!dishName) { msg.textContent = "Give the dish a name."; return; }
    if (dishByName(dishName)) { msg.textContent = "That dish already exists — search for it above."; return; }
    const carbsG = Math.max(0, +carbs.value || 0);
    const dish = sanitizeCustomDishes([{
      name: dishName, serving: serving.value, kcal: +kcal.value || 0,
      protein: +protein.value || 0, carbs: carbsG, fat: +fat.value || 0,
      fibre: 0, gl: Math.round(carbsG * 0.55), category: "veg",
    }])[0];
    settings.customDishes = [...(settings.customDishes || []), dish];
    meal.dishes.push({ name: dish.name, servings: 1 });
    try { await saveSettings(); } catch (e) { msg.textContent = `Saved locally, sync failed: ${e.message}`; }
    changed();
  };
  form.append(save, msg);
  container.appendChild(form);
  name.focus();
}

function mealCard(def) {
  const d = day(); const meal = d.meals[def.id];
  const score = def.id === "lunch" ? lunchScore(d)
    : mealHasFood(meal) ? 1 : 0;
  return itemCard(def.label, def.optional, score, () => {}, (body) => {
    // 1) Dish search first — the fastest way to log what you ate.
    const search = document.createElement("input");
    search.type = "search"; search.className = "dish-search";
    search.placeholder = `🔍 Search dishes to add…`;
    search.setAttribute("aria-label", `Add a dish to ${def.label}`);
    const results = document.createElement("div");
    search.oninput = () => {
      const q = search.value.trim(); results.innerHTML = "";
      if (q.length < 2) return;
      const matches = searchDishes(q);
      results.className = "search-results";
      if (!matches.length) {
        const p = document.createElement("p"); p.className = "muted small-text";
        p.textContent = `No dish found for "${q}". Add it as your own dish:`;
        results.appendChild(p);
      }
      for (const match of matches) {
        const b = document.createElement("button"); b.type = "button";
        b.innerHTML = `<span><strong>${esc(match.name)}</strong>${match.custom ? ' <span class="muted">(yours)</span>' : ""} <span class="muted">${esc(match.serving)}</span></span><span class="muted">~${match.kcal} kcal · ${match.protein}g protein</span>`;
        b.onclick = () => {
          const existing = meal.dishes.find((x) => x.name === match.name);
          if (existing) existing.servings = round(existing.servings + 0.5, 2);
          else meal.dishes.push({ name: match.name, servings: 1 });
          changed();
        };
        results.appendChild(b);
      }
      // Always offer creating a custom dish from the typed name.
      const addBtn = document.createElement("button"); addBtn.type = "button";
      addBtn.className = "add-custom-dish";
      addBtn.textContent = `＋ Add your own dish: "${q}"`;
      addBtn.onclick = () => showCustomDishForm(results, q, meal);
      results.appendChild(addBtn);
    };
    body.append(search, results);

    // 2) What you have logged so far.
    for (const dish of meal.dishes) {
      const row = document.createElement("div"); row.className = "dish-row";
      const info = dishByName(dish.name);
      row.innerHTML = `<span class="name">${esc(dish.name)} <span class="muted small-text">${esc(info?.serving || "")} · ~${Math.round((info?.kcal || 0) * dish.servings)} kcal</span></span>`;
      row.appendChild(counterEl(dish.servings, 0.5, (v) => {
        if (v < 0.5) meal.dishes = meal.dishes.filter((x) => x !== dish);
        else dish.servings = v;
        changed();
      }, (v) => `${v}×`, true));
      body.appendChild(row);
    }

    // 3) One-tap quick options.
    const chipLabel = document.createElement("div"); chipLabel.className = "chip-label";
    chipLabel.textContent = "Quick add — tap what you had";
    body.appendChild(chipLabel);
    const chips = document.createElement("div"); chips.className = "chips";
    for (const chip of def.chips) {
      const b = document.createElement("button"); b.type = "button";
      b.className = "chip" + (meal.chips.includes(chip) ? " on" : "");
      b.textContent = chip;
      b.onclick = () => {
        meal.chips = meal.chips.includes(chip) ? meal.chips.filter((c) => c !== chip) : [...meal.chips, chip];
        changed();
      };
      chips.appendChild(b);
    }
    body.appendChild(chips);
    if (def.id === "lunch" && lunchHasMain(meal) && !d.airFriedVeggies)
      body.appendChild(noteEl("⚠️ Air fried veggies not had yet — mandatory before lunch, so lunch is half done"));
    else if (def.id === "lunch" && d.airFriedVeggies && !lunchHasMain(meal))
      body.appendChild(noteEl("Air fried veggies done ✓ — add a lunch main to complete lunch"));

    const recent = recentFoods(def.id);
    if (recent.length) {
      const row = document.createElement("div"); row.className = "chips";
      row.innerHTML = '<span class="muted small-text" style="align-self:center">Recent:</span>';
      for (const name of recent) {
        const b = document.createElement("button"); b.type = "button"; b.className = "chip recent";
        b.textContent = name;
        b.onclick = () => { meal.dishes.push({ name, servings: 1 }); changed(); };
        row.appendChild(b);
      }
      body.appendChild(row);
    }

    const n = mealNutrition(meal, def.id, def.id === "lunch" && d.airFriedVeggies);
    if (n.kcal > 0) {
      const note = noteEl(`~${Math.round(n.kcal)} kcal · ${round(n.protein, 1)}g protein · sugar impact: ${glRating(n.gl)} (GL ${round(n.gl, 1)})`);
      note.classList.add("good"); body.appendChild(note);
    }

    // 4) Less-used details tucked away.
    const more = document.createElement("details"); more.className = "more";
    const moreSummary = document.createElement("summary");
    moreSummary.textContent = (def.id === "lunch" || def.id === "dinner")
      ? "Time, rotis & notes" : "Time & notes";
    more.appendChild(moreSummary);
    const meta = document.createElement("div"); meta.className = "meal-meta";
    const timeLabel = document.createElement("label"); timeLabel.textContent = "Approx time";
    const time = document.createElement("input"); time.type = "time"; time.value = meal.time;
    time.onchange = () => { meal.time = time.value || def.defaultTime; changed(); };
    timeLabel.appendChild(time); meta.appendChild(timeLabel);
    if (def.id === "lunch" || def.id === "dinner") {
      const rotiLabel = document.createElement("label");
      rotiLabel.append("Rotis ", counterEl(meal.rotis, 0.5, (v) => { meal.rotis = v; changed(); }));
      const katoriLabel = document.createElement("label");
      katoriLabel.append("Chutney / sabzi (katoris) ", counterEl(meal.katoris, 0.5, (v) => { meal.katoris = v; changed(); }));
      meta.append(rotiLabel, katoriLabel);
    }
    more.appendChild(meta);
    const notes = document.createElement("input");
    notes.type = "text"; notes.placeholder = "Notes (anything else you ate)"; notes.value = meal.notes;
    notes.onchange = () => { meal.notes = notes.value.slice(0, 500); changed(); };
    more.appendChild(notes);
    body.appendChild(more);
  }, `around ${def.defaultTime}`);
}

function renderChecklist() {
  const root = $("checklistRoot"); root.innerHTML = "";
  const d = day(); const g = goals();
  const meal = (id) => mealCard(MEALS.find((m) => m.id === id));
  const toggle = (key) => () => { d[key] = !d[key]; changed(); };
  const counterCard = (label, key, target, unit) => itemCard(label, true,
    clamp01(d[key] / (target || 10)), () => {},
    (body) => {
      body.appendChild(counterEl(d[key], 1, (v) => { d[key] = v; changed(); },
        (v) => `${v}/${target}`));
      if (d[key] > 0 && d[key] < target)
        body.appendChild(noteEl(`⚠️ Only ${d[key]} ${unit} so far. Target is ${target}.`));
    });

  // ---- Morning: wake-up routine + breakfast
  root.appendChild(sectionTitle("☀️ Morning", "wake up → breakfast"));
  root.appendChild(itemCard("Hot water", false,
    clamp01(d.hotWater / (g.hotWaterGoal || 2)),
    () => { d.hotWater = d.hotWater >= g.hotWaterGoal ? 0 : g.hotWaterGoal; changed(); },
    (body) => {
      body.appendChild(counterEl(d.hotWater, 1, (v) => { d.hotWater = v; changed(); },
        (v) => `${v} / ${g.hotWaterGoal} glasses`));
      if (d.hotWater > 0 && d.hotWater < g.hotWaterGoal)
        body.appendChild(noteEl(`⚠️ Only ${d.hotWater} so far. Target is ${g.hotWaterGoal}.`));
    }, `${g.hotWaterGoal} glasses after waking up`));
  root.appendChild(itemCard("Jeera water", false, d.jeeraWater ? 1 : 0, toggle("jeeraWater"),
    () => {}, "detox water after freshening up"));
  root.appendChild(meal("breakfast"));

  // ---- Meals: lunch & dinner, snacks tucked as optional
  root.appendChild(sectionTitle("🍽️ Meals", "lunch & dinner"));
  root.appendChild(itemCard("Air fried veggies (before lunch)", false,
    d.airFriedVeggies ? 1 : 0, toggle("airFriedVeggies"),
    (body) => {
      if (!d.airFriedVeggies)
        body.appendChild(noteEl("Mandatory before lunch — half of the lunch goal"));
    }, "mandatory before lunch"));
  root.appendChild(meal("lunch"));
  root.appendChild(optionalGroup("Snacks (optional) — midday & evening",
    [meal("middaySnack"), meal("eveningSnack")]));
  root.appendChild(meal("dinner"));

  // ---- Movement: steps first, then optional workout & breaks
  root.appendChild(sectionTitle("🚶 Movement", "steps & exercise"));
  root.appendChild(itemCard("Steps", false,
    clamp01(d.steps / (g.stepsGoal || 5000)), () => {},
    (body) => {
      const input = document.createElement("input");
      input.type = "number"; input.min = "0"; input.step = "100"; input.value = d.steps || "";
      input.placeholder = "Type today's steps";
      input.setAttribute("aria-label", "Steps today");
      input.onchange = () => { d.steps = Math.max(0, +input.value || 0); changed(); };
      body.appendChild(input);
      const quick = document.createElement("div"); quick.className = "chips";
      for (const add of [500, 1000, 2000]) {
        const b = document.createElement("button"); b.type = "button"; b.className = "chip";
        b.textContent = `+${add.toLocaleString()}`;
        b.onclick = () => { d.steps += add; changed(); };
        quick.appendChild(b);
      }
      body.appendChild(quick);
      if (d.steps > 0 && d.steps < g.stepsGoal)
        body.appendChild(noteEl(`⚠️ ${d.steps.toLocaleString()} steps — ${(g.stepsGoal - d.steps).toLocaleString()} to go`));
      else if (d.steps >= g.stepsGoal) {
        const note = noteEl(`🎉 Goal reached: ${d.steps.toLocaleString()} steps`);
        note.classList.add("good"); body.appendChild(note);
      }
    }, `goal ${g.stepsGoal.toLocaleString()} steps`));
  root.appendChild(optionalGroup("Workout & work-hour breaks (optional)", [
    itemCard("Workout", true, d.workout.types.length ? 1 : 0, () => {}, (body) => {
      const chips = document.createElement("div"); chips.className = "chips";
      for (const [id, label] of [["running", "🏃 Running"], ["functional", "Functional training"],
                                 ["strength", "🏋️ Strength training"], ["burpees", "Burpees"]]) {
        const b = document.createElement("button"); b.type = "button";
        b.className = "chip" + (d.workout.types.includes(id) ? " on" : ""); b.textContent = label;
        b.onclick = () => {
          d.workout.types = d.workout.types.includes(id)
            ? d.workout.types.filter((t) => t !== id) : [...d.workout.types, id];
          changed();
        };
        chips.appendChild(b);
      }
      body.appendChild(chips);
      if (d.workout.types.includes("running")) {
        const row = document.createElement("div"); row.className = "chips";
        for (const km of [1, 2, 3]) {
          const b = document.createElement("button"); b.type = "button";
          b.className = "chip" + (d.workout.runKm === km ? " on" : ""); b.textContent = `${km}K run`;
          b.onclick = () => { d.workout.runKm = km; changed(); };
          row.appendChild(b);
        }
        const other = document.createElement("input");
        other.type = "number"; other.min = "0"; other.step = "0.1"; other.placeholder = "Other distance (km)";
        other.value = d.workout.runKm != null && ![1, 2, 3].includes(d.workout.runKm) ? d.workout.runKm : "";
        other.onchange = () => { d.workout.runKm = other.value === "" ? null : Math.max(0, +other.value || 0); changed(); };
        body.append(row, other);
      }
      if (d.workout.types.includes("burpees")) {
        const label = document.createElement("label"); label.textContent = "Burpees count";
        label.appendChild(counterEl(d.workout.burpees, 5, (v) => { d.workout.burpees = v; changed(); }));
        const exact = document.createElement("input");
        exact.type = "number"; exact.min = "0"; exact.placeholder = "Or type the count";
        exact.onchange = () => { d.workout.burpees = Math.max(0, +exact.value || 0); changed(); };
        body.append(label, exact);
      }
      const notes = document.createElement("input");
      notes.type = "text"; notes.placeholder = "Workout notes (e.g. skipped — not feeling good)";
      notes.value = d.workout.notes;
      notes.onchange = () => { d.workout.notes = notes.value.slice(0, 500); changed(); };
      body.appendChild(notes);
    }),
    counterCard("Calf raises", "calfRaises", g.breaksGoal, "rounds"),
    counterCard("Eye blinking breaks", "eyeBlinking", g.breaksGoal, "rounds"),
  ]));

  // ---- Health extras (optional, collapsed)
  root.appendChild(sectionTitle("💊 Health extras", "optional"));
  root.appendChild(optionalGroup("Supplements, mints, body & mood (optional)", [
    itemCard("Supplements", true, d.supplements ? 1 : 0, toggle("supplements"), () => {}),
    itemCard("Neuro mints", true, d.neuroMints > 0 ? 1 : 0, () => {},
      (body) => {
        body.appendChild(counterEl(d.neuroMints, 1, (v) => { d.neuroMints = v; changed(); },
          (v) => `${v} mint${v === 1 ? "" : "s"}`));
        body.appendChild(noteEl("Counts toward caffeine, B6 and B12 on the Dashboard. Not sent in summaries. Follow the label dose."));
      }, "for macro/micro tracking only"),
    bodyCard(d),
  ]));

  // ---- Night
  root.appendChild(sectionTitle("🌙 Night", "wind down"));
  root.appendChild(itemCard("Night detox", false, d.nightDetox ? 1 : 0, toggle("nightDetox"), () => {}));
  root.appendChild(itemCard("Meditation", false, d.meditation ? 1 : 0, toggle("meditation"), () => {}));
  root.appendChild(itemCard("Yoga Nidra", false, d.yogaNidra ? 1 : 0, toggle("yogaNidra"), () => {}));
  root.appendChild(itemCard("Handful of soaked nuts", true, d.soakedNuts ? 1 : 0,
    toggle("soakedNuts"), () => {}, "end of day"));
}

function bodyCard(d) {
  const card = document.createElement("div"); card.className = "card";
  const { due, latest } = measurementDue();
  const whr = waistHipRatio(latest);
  card.innerHTML = `<h3>Body measurements (weekly)</h3>
    ${due ? `<p class="sunday-prompt">📏 Sunday check-in: time for this week's weight and tape measurements.
      Use a soft tape: snug on the skin, not tight.</p>` : ""}
    <p class="muted">${latest
      ? `Latest ${esc(shortDate(latest.date))}: weight ${latest.weightKg ?? "–"} kg · waist ${fmtLen(latest.waistCm)} · hips ${fmtLen(latest.hipsCm)}${whr ? ` · waist-hip ${whr}` : ""}`
      : "No measurements yet. Weigh in and tape neck, upper arm, chest, waist, hips and thigh — Sunday mornings work best."}</p>`;
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "btn primary";
  btn.textContent = latest ? "View / update measurements" : "Add measurements";
  btn.onclick = () => {
    analysisTab = "body";
    document.querySelector('[data-tab="dashboard"]')?.click();
    renderDashboard();
  };
  card.appendChild(btn);
  const moodLabel = document.createElement("div"); moodLabel.textContent = "Mood"; moodLabel.style.marginTop = "14px";
  const moodRow = document.createElement("div"); moodRow.className = "mood-row";
  for (const mood of ["😞", "😐", "🙂", "😄"]) {
    const b = document.createElement("button"); b.type = "button";
    b.className = "mood" + (d.mood === mood ? " on" : ""); b.textContent = mood;
    b.onclick = () => { d.mood = d.mood === mood ? null : mood; changed(); };
    moodRow.appendChild(b);
  }
  card.append(moodLabel, moodRow);
  return card;
}

// ---------------------------------------------------------- body measurements
// Weekly (Sunday-morning) weight + tape measurements. Stored as a dated list
// in the same storage blob; lengths always in cm, weight in kg — the
// cm/inches toggle is display-only. Blank by default; no values baked in.
const MEASURE_SITES = [
  { id: "neckCm", label: "Neck", hint: "around the base of the neck" },
  { id: "upperArmCm", label: "Upper arm", hint: "midway shoulder to elbow, arm relaxed" },
  { id: "chestCm", label: "Chest", hint: "fullest part, tape level under the arms" },
  { id: "waistCm", label: "Waist", hint: "narrowest point, usually just above the navel" },
  { id: "hipsCm", label: "Hips", hint: "fullest part of the hips/bottom" },
  { id: "thighCm", label: "Thigh", hint: "fullest part of one thigh" },
];
const MEASURE_FIELDS = ["weightKg", ...MEASURE_SITES.map((x) => x.id)];
const CM_PER_INCH = 2.54;
const measureUnit = () => settings.measurementUnit === "inches" ? "inches" : "cm";
const toDisplayLen = (cm) => cm == null ? null : measureUnit() === "inches" ? round(cm / CM_PER_INCH, 1) : round(cm, 1);
const fromDisplayLen = (v) => v === "" || v == null || !Number.isFinite(+v) ? null
  : round(measureUnit() === "inches" ? +v * CM_PER_INCH : +v, 1);
const fmtLen = (cm) => cm == null ? "–" : `${toDisplayLen(cm)} ${measureUnit() === "inches" ? "in" : "cm"}`;
const fmtDeltaLen = (cm) => cm == null ? "" : `${cm > 0 ? "+" : ""}${toDisplayLen(cm)} ${measureUnit() === "inches" ? "in" : "cm"}`;
function sanitizeMeasurement(raw) {
  if (!raw || typeof raw !== "object" || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date || "")) return null;
  const out = { date: raw.date };
  const ranges = { weightKg: [20, 400], neckCm: [15, 80], upperArmCm: [10, 80],
    chestCm: [40, 220], waistCm: [30, 250], hipsCm: [40, 250], thighCm: [20, 120] };
  let any = false;
  for (const f of MEASURE_FIELDS) {
    const v = raw[f];
    const [lo, hi] = ranges[f];
    out[f] = v != null && Number.isFinite(+v) && +v >= lo && +v <= hi ? round(+v, 1) : null;
    if (out[f] != null) any = true;
  }
  return any ? out : null;
}
function sanitizeMeasurements(raw) {
  if (!Array.isArray(raw)) return [];
  const byDate = new Map();
  for (const item of raw.slice(0, 520)) {
    const m = sanitizeMeasurement(item);
    if (m) byDate.set(m.date, m); // one entry per date; last wins
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}
// Legacy: body values used to live on daily entries (carried forward).
// Seed weekly entries from them, collapsing carried-forward repeats.
function measurementsFromEntries() {
  const out = []; let lastKey = "";
  for (const key of [...entries.keys()].sort()) {
    const b = entries.get(key).body || {};
    const m = sanitizeMeasurement({ date: key, weightKg: b.weightKg, chestCm: b.chestCm,
      waistCm: b.waistCm, hipsCm: b.hipsCm, upperArmCm: b.armsCm, thighCm: b.thighsCm });
    if (!m) continue;
    const tuple = MEASURE_FIELDS.map((f) => m[f] ?? "").join("|");
    if (tuple === lastKey) continue;
    lastKey = tuple; out.push(m);
  }
  return out;
}
const latestMeasurement = () => measurements.at(-1) || null;
const prevMeasurement = () => measurements.length > 1 ? measurements.at(-2) : null;
const waistHipRatio = (m) => m && m.waistCm && m.hipsCm ? round(m.waistCm / m.hipsCm, 2) : null;
function measurementDue() {
  // Due on Sunday morning if nothing recorded in the last 7 days.
  const latest = latestMeasurement();
  const isSunday = new Date(`${todayKey()}T12:00:00`).getDay() === 0;
  const stale = !latest || latest.date < addDays(todayKey(), -6);
  return { isSunday, stale, due: isSunday && stale, latest };
}
function upsertMeasurement(m) {
  const clean = sanitizeMeasurement(m);
  if (!clean) return null;
  measurements = sanitizeMeasurements([...measurements.filter((x) => x.date !== clean.date), clean]);
  // Mirror into that day's body fields so summaries/weight trend stay in sync.
  const d = getDay(clean.date);
  d.body = { weightKg: clean.weightKg, waistCm: clean.waistCm, hipsCm: clean.hipsCm,
             chestCm: clean.chestCm, armsCm: clean.upperArmCm, thighsCm: clean.thighCm };
  return clean;
}
function measurementDelta(field) {
  const cur = latestMeasurement(), prev = prevMeasurement();
  if (!cur || !prev || cur[field] == null || prev[field] == null) return null;
  return round(cur[field] - prev[field], 1);
}
function measurementsSummaryText() {
  if (!measurements.length) return "No body measurements recorded yet.";
  const lines = measurements.slice(-12).map((m) =>
    `${m.date}: weight ${m.weightKg ?? "–"} kg, ` +
    MEASURE_SITES.map((x) => `${x.label.toLowerCase()} ${m[x.id] ?? "–"} cm`).join(", ") +
    (waistHipRatio(m) ? `, waist-hip ratio ${waistHipRatio(m)}` : ""));
  return `Weekly body measurements (tape, cm):\n${lines.join("\n")}`;
}
// Buddy-summary measurements block. CONSENT RULE: only ever called when the
// user has ticked "Include body measurements & weight in WhatsApp/email
// summary" (settings.includeMeasurementsInSummary, default OFF). Latest entry
// on/before the summary date, with change vs the previous entry.
function measurementSummaryLine(key = selectedDate) {
  const upto = measurements.filter((m) => m.date <= key);
  const cur = upto.at(-1); if (!cur) return null;
  const prev = upto.length > 1 ? upto.at(-2) : null;
  const delta = (f, fmt) => prev && cur[f] != null && prev[f] != null && cur[f] !== prev[f]
    ? ` (${cur[f] > prev[f] ? "+" : ""}${fmt(round(cur[f] - prev[f], 1))} vs prev)` : "";
  const parts = [];
  if (cur.weightKg != null) parts.push(`Weight ${cur.weightKg} kg${delta("weightKg", (v) => `${v} kg`)}`);
  for (const site of MEASURE_SITES)
    if (cur[site.id] != null)
      parts.push(`${site.label} ${fmtLen(cur[site.id])}${delta(site.id, (v) => fmtLen(Math.abs(v)).replace(/^/, v < 0 ? "-" : ""))}`);
  const whr = waistHipRatio(cur);
  if (whr) parts.push(`Waist-hip ratio ${whr}`);
  return parts.length ? `• Body measurements (${shortDate(cur.date)}): ${parts.join(" · ")}` : null;
}

// ------------------------------------------------------------------ dashboard
function barRow(label, value, reference, unit, invert = false) {
  const pct = reference ? Math.min(100, (value / reference) * 100) : 0;
  const cls = invert ? (value > reference ? "low" : "") : pct >= 90 ? "" : pct >= 60 ? "mid" : "low";
  return `<div class="bar-row"><span>${esc(label)}</span>
    <div class="bar-track"><div class="bar-fill ${cls}" style="width:${pct}%"></div></div>
    <span>${round(value, value < 10 ? 1 : 0)} / ${reference} ${esc(unit)}</span></div>`;
}
function glCurveSvg(d) {
  const points = [];
  for (let mins = 360; mins <= 1440; mins += 15) {
    let level = 0;
    for (const def of MEALS) {
      const meal = d.meals[def.id];
      const gl = mealNutrition(meal, def.id).gl;
      if (!gl) continue;
      const [h, m] = meal.time.split(":").map(Number);
      const t = mins - (h * 60 + m);
      if (t >= 0 && t <= 240) level += gl * Math.exp(-((t - 50) ** 2) / (2 * 45 ** 2));
    }
    points.push([mins, level]);
  }
  const max = Math.max(10, ...points.map((p) => p[1]));
  const x = (mins) => 30 + ((mins - 360) / 1080) * 640;
  const y = (v) => 170 - (v / max) * 140;
  const path = points.map((p, i) => `${i ? "L" : "M"}${round(x(p[0]), 1)},${round(y(p[1]), 1)}`).join(" ");
  const peak = points.reduce((a, b) => (b[1] > a[1] ? b : a), points[0]);
  const peakTime = `${String(Math.floor(peak[0] / 60)).padStart(2, "0")}:${String(peak[0] % 60).padStart(2, "0")}`;
  const markers = MEALS.map((def) => {
    const [h, m] = d.meals[def.id].time.split(":").map(Number);
    const mx = x(h * 60 + m);
    return `<line x1="${mx}" y1="20" x2="${mx}" y2="170" stroke="#cbd5e1" stroke-dasharray="3 3"/>
      <text x="${mx}" y="186" font-size="11" text-anchor="middle" fill="#5f6b64">${def.label[0]}</text>`;
  }).join("");
  return `<svg class="chart" viewBox="0 0 700 200" role="img" aria-label="Estimated glycemic load curve">
    <rect x="30" y="20" width="640" height="50" fill="#fee2e2"/><rect x="30" y="70" width="640" height="50" fill="#fef9c3"/>
    <rect x="30" y="120" width="640" height="50" fill="#dcfce7"/>${markers}
    <path d="${path}" fill="none" stroke="#166534" stroke-width="2.5"/>
    <text x="30" y="14" font-size="12" fill="#5f6b64">Estimated peak ~${peakTime} (GL ${round(peak[1], 1)}) · food-based estimate, not a measurement</text>
  </svg>`;
}
function weightTrendSvg(rangeRows = null) {
  const rows = (rangeRows
    ? rangeRows.filter((r) => r.entry?.body.weightKg != null).map((r) => [r.key, r.entry])
    : [...entries.entries()].filter(([, d]) => d.body.weightKg != null)
        .sort(([a], [b]) => a.localeCompare(b)).slice(-30));
  if (rows.length < 2) return '<p class="muted">Log weight on at least two days to see the trend.</p>';
  const vals = rows.map(([, d]) => d.body.weightKg);
  const target = goals().targetWeightKg;
  const min = Math.min(...vals, target ?? Infinity) - 1, max = Math.max(...vals, target ?? -Infinity) + 1;
  const x = (i) => 30 + (i / (rows.length - 1)) * 640;
  const y = (v) => 160 - ((v - min) / (max - min)) * 130;
  const path = rows.map(([, d], i) => `${i ? "L" : "M"}${round(x(i), 1)},${round(y(d.body.weightKg), 1)}`).join(" ");
  const targetLine = target != null
    ? `<line x1="30" y1="${y(target)}" x2="670" y2="${y(target)}" stroke="#b45309" stroke-dasharray="5 4"/>
       <text x="670" y="${y(target) - 4}" font-size="11" text-anchor="end" fill="#b45309">target ${target} kg</text>` : "";
  return `<svg class="chart" viewBox="0 0 700 180" role="img" aria-label="Weight trend">
    ${targetLine}<path d="${path}" fill="none" stroke="#166534" stroke-width="2.5"/>
    <text x="30" y="176" font-size="11" fill="#5f6b64">${esc(rows[0][0])} · ${vals[0]} kg</text>
    <text x="670" y="176" font-size="11" text-anchor="end" fill="#5f6b64">${esc(rows.at(-1)[0])} · ${vals.at(-1)} kg</text></svg>`;
}

// ---------------------------------------------------------- analysis tabs
// Day | Week | Month analysis. All figures are rough food-based estimates.
// Averages count only days with logged food (kcal > 0); completion averages
// count days that have an entry. Unlogged days are shown, never invented.
let analysisTab = "day";            // "day" | "week" | "month"
let analysisMonth = null;           // "YYYY-MM", defaults to selected day's month

const refFor = () => REFERENCES[goals().reference] || REFERENCES.male;
const refLabel = () => goals().reference === "female" ? "average Indian woman" : "average Indian man";
const shortDate = (key) => new Date(`${key}T12:00:00`)
  .toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
const monthLabel = (ym) => new Date(`${ym}-15T12:00:00`)
  .toLocaleDateString(undefined, { month: "long", year: "numeric" });

function analysisRows(keys) {
  return keys.map((key) => {
    const entry = entries.get(key) || null;
    const nutrition = entry ? dayNutrition(entry).total : null;
    return { key, entry, nutrition,
             pct: entry ? completion(entry).pct : null,
             loggedFood: !!(nutrition && nutrition.kcal > 0) };
  });
}
const avgOf = (rows, fn) => rows.length ? rows.reduce((s, r) => s + fn(r), 0) / rows.length : 0;
function avgNutrition(rows) {
  const avg = zeroNutrition();
  if (rows.length) for (const k of NUTRIENTS) avg[k] = avgOf(rows, (r) => r.nutrition[k]);
  return avg;
}
function nutrientBars(n, ref) {
  return barRow("Calories", n.kcal, ref.kcal, "kcal")
    + barRow("Protein", n.protein, ref.protein, "g")
    + barRow("Carbs", n.carbs, ref.carbs, "g")
    + barRow("Fat", n.fat, ref.fat, "g")
    + barRow("Fibre", n.fibre, ref.fibre, "g")
    + barRow("Iron", n.iron, ref.iron, "mg")
    + barRow("Calcium", n.calcium, ref.calcium, "mg")
    + barRow("Vitamin C", n.vitC, ref.vitC, "mg")
    + barRow("Vitamin B12", n.b12, ref.b12, "mcg")
    + barRow("Vitamin B6", n.b6, ref.b6, "mg")
    + barRow("Caffeine", n.caffeine, ref.caffeine, "mg", true);
}
function statCards(cards) {
  return `<div class="stat-grid">${cards.map(([v, l]) =>
    `<div class="stat"><strong>${esc(v)}</strong><span>${esc(l)}</span></div>`).join("")}</div>`;
}
const emptyState = (msg) => `<div class="card empty-state"><p class="muted">${esc(msg)}</p></div>`;
// Simple labelled bar chart; values may be null (shown as a gap).
function miniBarsSvg(rows, valueFn, limit, format = (v) => Math.round(v)) {
  const values = rows.map(valueFn);
  const max = Math.max(limit || 0, ...values.filter((v) => v != null), 1);
  const w = 700 / rows.length;
  const rects = rows.map((r, i) => {
    const v = values[i];
    const label = new Date(`${r.key}T12:00:00`).toLocaleDateString(undefined, { weekday: "narrow" });
    if (v == null) return `<text x="${i * w + w / 2}" y="150" font-size="11" text-anchor="middle" fill="#9aa79e">–</text>
      <text x="${i * w + w / 2}" y="166" font-size="11" text-anchor="middle" fill="#5f6b64">${label}</text>`;
    const h = Math.max(2, (v / max) * 130);
    const fill = limit && v > limit * 1.2 ? "#ef4444" : limit && v > limit ? "#f59e0b" : "#22c55e";
    return `<rect x="${i * w + 10}" y="${150 - h}" width="${w - 20}" height="${h}" rx="4" fill="${fill}"/>
      <text x="${i * w + w / 2}" y="${142 - h}" font-size="11" text-anchor="middle">${esc(format(v))}</text>
      <text x="${i * w + w / 2}" y="166" font-size="11" text-anchor="middle" fill="#5f6b64">${label}</text>`;
  }).join("");
  const limitLine = limit
    ? `<line x1="0" y1="${150 - (limit / max) * 130}" x2="700" y2="${150 - (limit / max) * 130}" stroke="#b45309" stroke-dasharray="5 4"/>` : "";
  return `<svg class="chart" viewBox="0 0 700 180" role="img">${rects}${limitLine}</svg>`;
}
function weightChange(rows) {
  const weighed = rows.filter((r) => r.entry?.body.weightKg != null);
  if (weighed.length < 2) return null;
  const first = weighed[0], last = weighed.at(-1);
  return { first, last, delta: round(last.entry.body.weightKg - first.entry.body.weightKg, 1) };
}
function supplementIdeasCard(logged, ref) {
  const avg = avgNutrition(logged);
  const low = logged.length >= 3
    ? [["protein", "g", "dal, curd, eggs, paneer, sprouts"], ["fibre", "g", "vegetables, millets, whole dals"],
       ["iron", "mg", "ragi, leafy greens, dates — test haemoglobin/ferritin before iron supplements"],
       ["calcium", "mg", "curd, milk, ragi, sesame"], ["vitC", "mg", "amla, guava, citrus, capsicum"],
       ["b12", "mcg", "dairy, eggs — ask about a B12 test if persistently low"]]
      .filter(([k]) => avg[k] < ref[k] * 0.75)
    : [];
  return `<div class="card"><h2>Supplement ideas (food first)</h2>
    ${logged.length < 3 ? '<p class="muted">Needs at least 3 days with logged food in this period.</p>'
      : low.length
        ? `<ul class="insight-list">${low.map(([k, unit, tip]) =>
            `<li><strong>${k}</strong> averaging ${round(avg[k], 1)} ${unit}/day — try ${esc(tip)}. Discuss supplements with your doctor; no doses here.</li>`).join("")}</ul>`
        : '<p>No nutrient is averaging under 75% of reference in this period. 🎉</p>'}
    <p class="muted">Vitamin D and omega-3 aren't tracked; low vitamin D is common in India — a blood test is worth asking about. Estimates only, not medical advice.</p>
  </div>`;
}
// "Analyse with Muse" is the primary action (not copy-paste): Muse-built
// copies wire it to native in-app/chat analysis, the Claude artifact calls
// Claude in-artifact, and the plain browser reference honestly falls back to
// copying the prompt. Hosts may inject window.__trackerAnalyse(prompt, kind)
// returning analysis text (Muse space action / Claude complete()).
const analysePlatform = () =>
  typeof window !== "undefined" && typeof window.__trackerAnalyse === "function" ? "muse"
  : typeof window !== "undefined" && window.Muse && typeof window.claude.complete === "function" ? "claude"
  : storage.backend === "claude" ? "claude" : "browser";
const analyseName = () => analysePlatform() === "claude" ? "Claude" : "Muse";
function analyseButton(kind, periodLabel) {
  return `<button class="btn primary big" type="button" data-analyse="${kind}">✨ Analyse ${esc(periodLabel)} with ${analyseName()}</button>
  <button class="btn small ghost analyse-copy" type="button" data-copy-prompt="${kind}">Copy prompt instead</button>
  <div class="analysis-result hidden" data-analysis-result="${kind}" role="status"></div>`;
}
async function runAnalysis(kind, resultEl, btn) {
  const prompt = analysisPrompt(kind);
  const show = (html) => { resultEl.innerHTML = html; resultEl.classList.remove("hidden"); };
  if (btn) btn.disabled = true;
  try {
    let text = null;
    if (typeof window.__trackerAnalyse === "function")
      text = await window.__trackerAnalyse(prompt, kind);
    else if (window.Muse && typeof window.claude.complete === "function")
      text = await window.claude.complete(prompt);
    if (text) {
      show(`<h3>✨ Analysis from ${analyseName()}</h3><div class="analysis-text">${esc(String(text)).replace(/\n/g, "<br>")}</div>
        <p class="muted small-text">Rough estimates only, not medical advice.</p>`);
      return;
    }
    throw new Error("native analysis unavailable");
  } catch {
    // Honest browser fallback: no native Muse/Claude here, so copy the prompt.
    let copied = false;
    try { await navigator.clipboard.writeText(prompt); copied = true; } catch { /* shown below */ }
    show(`<h3>✨ Analyse with Muse</h3>
      <p>Native analysis runs inside your Muse (or Claude) copy of this tracker — open it there and tap
      <strong>Analyse with ${analyseName()}</strong> and your ${analyseName()} reads your tracker data directly, no copy-paste.
      ${copied ? "For this browser copy, the analysis prompt has been copied — paste it into Muse or Claude." : "Copy the prompt below into Muse or Claude:"}</p>
      <details><summary>Analysis prompt</summary><pre class="summary-preview">${esc(prompt)}</pre></details>`);
  } finally { if (btn) btn.disabled = false; }
}
function bindAnalyseButtons(root) {
  root.querySelectorAll("[data-analyse]").forEach((b) => {
    b.onclick = () => {
      const el = root.querySelector(`[data-analysis-result="${b.dataset.analyse}"]`)
        || document.querySelector(`[data-analysis-result="${b.dataset.analyse}"]`);
      if (el) { el.innerHTML = "<p>Analysing…</p>"; el.classList.remove("hidden"); runAnalysis(b.dataset.analyse, el, b); }
    };
  });
  root.querySelectorAll("[data-copy-prompt]").forEach((b) => {
    b.onclick = async () => {
      try { await navigator.clipboard.writeText(analysisPrompt(b.dataset.copyPrompt)); alert("Prompt copied — paste it into Muse or Claude."); }
      catch { alert("Could not copy automatically."); }
    };
  });
}

function dayInsights(d, total, perMeal, ref) {
  const well = [], low = [], tips = [];
  const { pct, scores } = completion(d);
  if (pct >= 80) well.push(`Strong day overall — ${pct}% of required goals done.`);
  if (d.airFriedVeggies) well.push("Air-fried veggies before lunch: done. 🥦");
  else if (lunchHasMain(d.meals.lunch)) { low.push("Lunch main had, but air-fried veggies before lunch were missed."); tips.push("Keep a small bowl of air-fried veggies ready before lunch — fibre first steadies the meal."); }
  if (total.protein >= ref.protein * 0.9) well.push(`Protein on target (${round(total.protein, 0)}g).`);
  else if (total.kcal > 0 && total.protein < ref.protein * 0.6) { low.push(`Protein low (${round(total.protein, 0)}g vs ~${ref.protein}g reference).`); tips.push("Add dal, curd, eggs, paneer or sprouts to one meal."); }
  if (total.fibre >= ref.fibre * 0.9) well.push(`Fibre looking good (${round(total.fibre, 0)}g).`);
  else if (total.kcal > 0 && total.fibre < ref.fibre * 0.6) { low.push(`Fibre low (${round(total.fibre, 0)}g).`); tips.push("Vegetables, whole dals or millets at lunch/dinner lift fibre fast."); }
  const highMeals = MEALS.filter((def) => glRating(perMeal[def.id].gl) === "high");
  if (highMeals.length) { low.push(`High estimated glycemic load at ${highMeals.map((m) => m.label.toLowerCase()).join(", ")}.`); tips.push("Pair rice/roti with dal, curd or vegetables, or trim the portion by half a serving."); }
  else if (total.kcal > 0) well.push("No meal had a high estimated glycemic load.");
  if (d.steps >= goals().stepsGoal) well.push(`Steps goal reached (${d.steps.toLocaleString()}).`);
  else if (d.steps > 0) low.push(`Steps ${d.steps.toLocaleString()} of ${goals().stepsGoal.toLocaleString()} goal.`);
  for (const s of scores.filter((x) => x.score === 0 && !["lunch", "steps"].includes(x.id)))
    low.push(`${s.label} not done.`);
  if (!tips.length && total.kcal > 0) tips.push("Keep the same pattern tomorrow; consistency beats perfection.");
  return { well, low, tips };
}

function renderDayAnalysis() {
  const d = day(); const ref = refFor();
  const { perMeal, total } = dayNutrition(d);
  const hasFood = total.kcal > 0;
  const macroSplit = hasFood
    ? `Carbs ${Math.round((total.carbs * 4 / total.kcal) * 100)}% · Protein ${Math.round((total.protein * 4 / total.kcal) * 100)}% · Fat ${Math.round((total.fat * 9 / total.kcal) * 100)}%`
    : "Log a meal to see the split.";
  const mealTable = (fields, labels) => `<div class="table-wrap"><table><tr><th>Meal</th>${labels.map((l) => `<th>${l}</th>`).join("")}</tr>
    ${MEALS.map((def) => `<tr><td>${def.label}</td>${fields.map((f) => `<td>${round(perMeal[def.id][f], 1)}</td>`).join("")}</tr>`).join("")}
    <tr><td><strong>Total</strong></td>${fields.map((f) => `<td><strong>${round(total[f], 1)}</strong></td>`).join("")}</tr></table></div>`;
  const ins = dayInsights(d, total, perMeal, ref);
  const list = (items, fallback) => items.length
    ? `<ul class="insight-list">${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`
    : `<p class="muted">${esc(fallback)}</p>`;
  return `
  <p class="analysis-range">${esc(prettyDate(selectedDate))}${selectedDate === todayKey() ? " · today" : ""}</p>
  ${statCards([[`${completion(d).pct}%`, "goals done"], [`${Math.round(total.kcal)}`, "kcal"],
               [`${round(total.protein, 0)}g`, "protein"], [`${round(total.gl, 0)}`, "glycemic load"]])}
  ${hasFood ? "" : emptyState("No food logged for this day yet — tick meals on the Today tab and the analysis fills in here.")}
  <div class="card"><h2>Day insights</h2>
    <h3 class="insight-head good">Went well</h3>${list(ins.well, "Tick a few items and wins will show up here.")}
    <h3 class="insight-head low">Low / missed</h3>${list(ins.low, "Nothing flagged. 🎉")}
    <h3 class="insight-head tip">Tips for tomorrow</h3>${list(ins.tips, "Log food to get practical tips.")}
    ${analyseButton("day", "day")}
  </div>
  <div class="card"><h2>Day vs reference (${refLabel()})</h2>
    ${nutrientBars(total, ref)}
    <p class="muted">Macro split: ${macroSplit}</p>
    <p class="muted">Estimated glycemic load: <strong>${round(total.gl, 1)}</strong>
      (typical daily guide ~${ref.glLimit}). Rough food-based estimate, not a measurement.</p>
  </div>
  <div class="card"><h2>Per-meal nutrition</h2>
    ${mealTable(["kcal", "protein", "carbs", "fat", "fibre", "gl"],
                ["kcal", "Protein g", "Carbs g", "Fat g", "Fibre g", "GL"])}
  </div>
  <div class="card"><h2>Micros per meal</h2>
    ${mealTable(["iron", "calcium", "vitC", "b12"], ["Iron mg", "Calcium mg", "Vit C mg", "B12 mcg"])}
  </div>
  <div class="card"><h2>Estimated sugar / insulin curve</h2>${glCurveSvg(d)}</div>`;
}

function renderWeekAnalysis() {
  const ref = refFor();
  const keys = Array.from({ length: 7 }, (_, i) => addDays(selectedDate, i - 6));
  const rows = analysisRows(keys);
  const present = rows.filter((r) => r.entry);
  const logged = rows.filter((r) => r.loggedFood);
  const avg = avgNutrition(logged);
  const { streak } = streakAndWeek();
  const weekScore = present.length ? Math.round(avgOf(present, (r) => r.pct)) : 0;
  const best = present.length ? present.reduce((a, b) => (b.pct > a.pct ? b : a)) : null;
  const worst = present.length ? present.reduce((a, b) => (b.pct < a.pct ? b : a)) : null;
  const wc = weightChange(rows);
  const missedAirFried = present.filter((r) => !r.entry.airFriedVeggies).length;
  const avgSteps = present.length ? Math.round(avgOf(present, (r) => r.entry.steps)) : 0;
  const stepsGoalDays = present.filter((r) => r.entry.steps >= goals().stepsGoal).length;
  const dayTable = `<div class="table-wrap"><table><tr><th>Day</th><th>Done %</th><th>kcal</th><th>Protein</th><th>Fibre</th><th>GL</th><th>Steps</th></tr>
    ${rows.map((r) => `<tr><td>${esc(shortDate(r.key))}</td>
      <td>${r.pct == null ? "–" : r.pct + "%"}</td>
      <td>${r.loggedFood ? Math.round(r.nutrition.kcal) : "–"}</td>
      <td>${r.loggedFood ? round(r.nutrition.protein, 1) : "–"}</td>
      <td>${r.loggedFood ? round(r.nutrition.fibre, 1) : "–"}</td>
      <td>${r.loggedFood ? round(r.nutrition.gl, 1) : "–"}</td>
      <td>${r.entry ? r.entry.steps.toLocaleString() : "–"}</td></tr>`).join("")}
    </table></div>`;
  return `
  <p class="analysis-range">${esc(shortDate(keys[0]))} – ${esc(shortDate(keys.at(-1)))} · ${present.length} of 7 days logged</p>
  ${statCards([[`${weekScore}%`, "week score"], [`${streak}`, "day streak 🔥"],
               [`${logged.length ? Math.round(avg.kcal) : "–"}`, "avg kcal/day"],
               [`${logged.length ? round(avg.protein, 0) + "g" : "–"}`, "avg protein/day"]])}
  ${present.length ? "" : emptyState("Nothing logged this week yet. Tick today on the Today tab and your week analysis starts here.")}
  <div class="card"><h2>Completion % by day</h2>
    ${miniBarsSvg(rows, (r) => r.pct, 80, (v) => `${v}%`)}
    <p class="muted">Dashed line = 80% streak threshold.</p></div>
  <div class="card"><h2>Calories by day</h2>
    ${miniBarsSvg(rows, (r) => r.loggedFood ? r.nutrition.kcal : null, ref.kcal)}</div>
  <div class="card"><h2>Protein by day (g)</h2>
    ${miniBarsSvg(rows, (r) => r.loggedFood ? r.nutrition.protein : null, ref.protein)}</div>
  <div class="card"><h2>Glycemic load by day</h2>
    ${miniBarsSvg(rows, (r) => r.loggedFood ? r.nutrition.gl : null, ref.glLimit)}
    <p class="muted">Rough food-based estimate, not measured blood sugar.</p></div>
  <div class="card"><h2>Weekly averages vs reference (${refLabel()})</h2>
    ${logged.length ? `${nutrientBars(avg, ref)}
      <p class="muted">Averaged over ${logged.length} day${logged.length === 1 ? "" : "s"} with logged food.
      Unlogged meals count as not eaten, so skipped logging makes averages look low.</p>`
      : '<p class="muted">Log meals to see weekly averages.</p>'}
  </div>
  <div class="card"><h2>Week patterns</h2>
    ${present.length ? `<ul class="insight-list">
      <li>Best day: <strong>${esc(shortDate(best.key))}</strong> at ${best.pct}%${worst.key !== best.key ? ` · lowest: <strong>${esc(shortDate(worst.key))}</strong> at ${worst.pct}%` : ""}.</li>
      <li>Air-fried veggies before lunch missed on <strong>${missedAirFried}</strong> of ${present.length} logged day${present.length === 1 ? "" : "s"}.</li>
      <li>Steps averaged <strong>${avgSteps.toLocaleString()}</strong>/day; goal reached on ${stepsGoalDays} day${stepsGoalDays === 1 ? "" : "s"}.</li>
      <li>${wc ? `Weight ${wc.first.entry.body.weightKg} kg → ${wc.last.entry.body.weightKg} kg (<strong>${wc.delta > 0 ? "+" : ""}${wc.delta} kg</strong>).`
               : "Log weight on at least two days to see the week's change."}</li>
    </ul>` : '<p class="muted">Patterns appear once you have logged days.</p>'}
    ${analyseButton("week", "week")}
  </div>
  <div class="card"><h2>Day by day</h2>${dayTable}</div>
  ${supplementIdeasCard(logged, ref)}
  <div class="card"><h2>Weight trend</h2>${weightTrendSvg()}</div>`;
}

function renderMonthAnalysis() {
  const ref = refFor();
  if (!analysisMonth) analysisMonth = selectedDate.slice(0, 7);
  const ym = analysisMonth;
  const [y, m] = ym.split("-").map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const keys = Array.from({ length: daysInMonth },
    (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`);
  const rows = analysisRows(keys);
  const present = rows.filter((r) => r.entry);
  const logged = rows.filter((r) => r.loggedFood);
  const avg = avgNutrition(logged);
  const wc = weightChange(rows);
  // Longest >=80% run inside the month.
  let longest = 0, run = 0;
  for (const r of rows) { run = r.pct != null && r.pct >= 80 ? run + 1 : 0; longest = Math.max(longest, run); }
  const airFriedDays = present.filter((r) => r.entry.airFriedVeggies).length;
  const stepsTotal = present.reduce((s, r) => s + r.entry.steps, 0);
  const stepsGoalDays = present.filter((r) => r.entry.steps >= goals().stepsGoal).length;
  const highGlDays = logged.filter((r) => r.nutrition.gl > ref.glLimit).length;
  // Most-logged foods: dish servings + quick chips, by times logged.
  const foodCounts = new Map();
  for (const r of present) for (const def of MEALS) {
    const meal = r.entry.meals[def.id];
    for (const chip of meal.chips) foodCounts.set(chip, (foodCounts.get(chip) || 0) + 1);
    for (const d of meal.dishes) foodCounts.set(d.name, (foodCounts.get(d.name) || 0) + d.servings);
  }
  const topFoods = [...foodCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  // Calendar heatmap (weeks starting Sunday). Tap a day to open it in Day tab.
  const firstDow = new Date(`${ym}-01T12:00:00`).getDay();
  const cells = Array.from({ length: firstDow }, () => '<span class="heat-cell blank"></span>')
    .concat(rows.map((r) => {
      const future = r.key > todayKey();
      const cls = future ? "future" : r.pct == null ? "none"
        : r.pct >= 80 ? "good" : r.pct >= 40 ? "mid" : "low";
      return `<button type="button" class="heat-cell ${cls}${r.key === selectedDate ? " selected" : ""}"
        data-heat-day="${r.key}" ${future ? "disabled" : ""}
        title="${esc(shortDate(r.key))}${r.pct == null ? "" : ` · ${r.pct}%`}">
        ${Number(r.key.slice(8))}<span>${r.pct == null ? "" : r.pct + "%"}</span></button>`;
    })).join("");
  const insights = [];
  if (present.length) {
    insights.push(`Logged ${present.length} of ${keys.filter((k) => k <= todayKey()).length} days so far; average completion ${Math.round(avgOf(present, (r) => r.pct))}%.`);
    insights.push(`Air-fried veggies before lunch on ${airFriedDays} of ${present.length} logged days (${Math.round(airFriedDays / present.length * 100)}%).`);
    insights.push(`Steps goal reached on ${stepsGoalDays} days; ${stepsTotal.toLocaleString()} steps in total.`);
    if (logged.length) insights.push(`Average protein ${round(avg.protein, 0)}g/day vs ~${ref.protein}g reference; ${highGlDays} day${highGlDays === 1 ? "" : "s"} over the glycemic-load guide.`);
    if (wc) insights.push(`Weight ${wc.first.entry.body.weightKg} kg → ${wc.last.entry.body.weightKg} kg (${wc.delta > 0 ? "+" : ""}${wc.delta} kg this month).`);
  }
  return `
  <div class="month-nav">
    <button class="btn icon-btn" type="button" data-month-nav="-1" aria-label="Previous month">‹</button>
    <strong>${esc(monthLabel(ym))}</strong>
    <button class="btn icon-btn" type="button" data-month-nav="1" aria-label="Next month"
      ${ym >= todayKey().slice(0, 7) ? "disabled" : ""}>›</button>
  </div>
  <p class="analysis-range">${present.length} day${present.length === 1 ? "" : "s"} logged · ${logged.length} with food</p>
  ${statCards([[`${present.length ? Math.round(avgOf(present, (r) => r.pct)) : "–"}${present.length ? "%" : ""}`, "avg completion"],
               [`${longest}`, "best streak (days)"],
               [`${logged.length ? Math.round(avg.kcal) : "–"}`, "avg kcal/day"],
               [`${wc ? `${wc.delta > 0 ? "+" : ""}${wc.delta} kg` : "–"}`, "weight change"]])}
  ${present.length ? "" : emptyState(`Nothing logged in ${monthLabel(ym)} yet. Days you tick will light up on the calendar below.`)}
  <div class="card"><h2>Completion calendar</h2>
    <div class="heat-grid heat-head">${["S", "M", "T", "W", "T", "F", "S"].map((d) => `<span>${d}</span>`).join("")}</div>
    <div class="heat-grid">${cells}</div>
    <p class="muted">Green ≥ 80% · amber 40–79% · red &lt; 40% · outline = not logged. Tap a day to analyse it.</p>
  </div>
  <div class="card"><h2>Month insights</h2>
    ${insights.length ? `<ul class="insight-list">${insights.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`
      : '<p class="muted">Insights appear once you have logged days this month.</p>'}
    ${analyseButton("month", "month")}
  </div>
  <div class="card"><h2>Monthly averages vs reference (${refLabel()})</h2>
    ${logged.length ? `${nutrientBars(avg, ref)}
      <p class="muted">Averaged over ${logged.length} day${logged.length === 1 ? "" : "s"} with logged food.
      Totals: ${Math.round(logged.reduce((s, r) => s + r.nutrition.kcal, 0)).toLocaleString()} kcal ·
      ${round(logged.reduce((s, r) => s + r.nutrition.protein, 0), 0)}g protein ·
      ${stepsTotal.toLocaleString()} steps. Rough estimates only.</p>`
      : '<p class="muted">Log meals to see monthly averages.</p>'}
  </div>
  <div class="card"><h2>Most-logged foods</h2>
    ${topFoods.length ? topFoods.map(([name, count]) =>
      `<div class="dish-row"><span class="name">${esc(name)}</span>
       <span class="muted">×${round(count, 1)}</span></div>`).join("")
      : '<p class="muted">Foods you log most often will rank here.</p>'}
  </div>
  ${supplementIdeasCard(logged, ref)}
  <div class="card"><h2>Weight trend</h2>${weightTrendSvg(rows)}</div>`;
}


// ---- Analyse > Body: visual weekly measurements
function bodyDiagramSvg(m) {
  // Simple front silhouette with tape rings; tapping a ring edits that site.
  const rings = {
    neckCm:     { y: 62,  rx: 16, label: "Neck" },
    chestCm:    { y: 108, rx: 42, label: "Chest" },
    upperArmCm: { y: 118, rx: 13, cx: 52, label: "Upper arm" },
    waistCm:    { y: 150, rx: 36, label: "Waist" },
    hipsCm:     { y: 182, rx: 42, label: "Hips" },
    thighCm:    { y: 228, rx: 17, cx: 84, label: "Thigh" },
  };
  const ringSvg = Object.entries(rings).map(([id, r]) => {
    const cx = r.cx ?? 110;
    const val = m ? fmtLen(m[id]) : "–";
    return `<g class="tape-ring" data-measure-site="${id}" role="button" tabindex="0"
        aria-label="Edit ${r.label}, currently ${val}">
      <ellipse cx="${cx}" cy="${r.y}" rx="${r.rx}" ry="7" fill="none" stroke="#15803d" stroke-width="3"/>
      <title>${r.label}: ${val} — tap to edit</title></g>`;
  }).join("");
  return `<svg class="body-diagram" viewBox="0 0 220 330" role="img"
      aria-label="Body diagram with measurement tape lines">
    <circle cx="110" cy="34" r="22" fill="#f3e2cf" stroke="#94a39a"/>
    <path d="M92 54 Q110 46 128 54 L138 96 Q140 140 132 176 L128 210 L122 300 L104 300 L110 222 L116 300 L98 300 L92 210 L88 176 Q80 140 82 96 Z"
      fill="#dcefe2" stroke="#94a39a" stroke-width="1.5"/>
    <path d="M84 66 Q58 92 50 150 L44 196" fill="none" stroke="#c9a888" stroke-width="13" stroke-linecap="round"/>
    <path d="M136 66 Q162 92 170 150 L176 196" fill="none" stroke="#c9a888" stroke-width="13" stroke-linecap="round"/>
    <path d="M88 176 L132 176 L130 216 L90 216 Z" fill="#475569"/>
    ${ringSvg}
  </svg>`;
}
function trendSvg(field, label, unit, isLength = true) {
  const rows = measurements.filter((m) => m[field] != null).slice(-26);
  if (rows.length < 2)
    return `<div class="trend-card"><h3>${esc(label)}</h3><p class="muted">Two weekly entries draw the trend.</p></div>`;
  const vals = rows.map((m) => isLength ? toDisplayLen(m[field]) : m[field]);
  const min = Math.min(...vals), max = Math.max(...vals);
  const pad = Math.max((max - min) * 0.25, isLength ? 0.5 : 0.5);
  const x = (i) => 8 + (i / (rows.length - 1)) * 284;
  const y = (v) => 78 - ((v - (min - pad)) / ((max + pad) - (min - pad))) * 62;
  const path = vals.map((v, i) => `${i ? "L" : "M"}${round(x(i), 1)},${round(y(v), 1)}`).join(" ");
  const dots = vals.map((v, i) => `<circle cx="${round(x(i), 1)}" cy="${round(y(v), 1)}" r="3" fill="#15803d"><title>${rows[i].date}: ${v} ${unit}</title></circle>`).join("");
  const delta = round(vals.at(-1) - vals[0], 1);
  return `<div class="trend-card"><h3>${esc(label)}</h3>
    <svg class="chart" viewBox="0 0 300 96" role="img" aria-label="${esc(label)} trend">
      <path d="${path}" fill="none" stroke="#15803d" stroke-width="2.5"/>${dots}
      <text x="8" y="94" font-size="10" fill="#5f6b64">${esc(shortDate(rows[0].date))} · ${vals[0]} ${unit}</text>
      <text x="292" y="94" font-size="10" text-anchor="end" fill="#5f6b64">${esc(shortDate(rows.at(-1).date))} · ${vals.at(-1)} ${unit}</text>
    </svg>
    <p class="muted">${delta > 0 ? "+" : ""}${delta} ${unit} since ${esc(shortDate(rows[0].date))}</p></div>`;
}
function renderBodyAnalysis() {
  const latest = latestMeasurement(), prev = prevMeasurement();
  const { due, stale } = measurementDue();
  const unit = measureUnit();
  const edit = measurements.find((m) => m.date === measureEditDate) || null;
  const formDate = edit ? edit.date : todayKey();
  const fv = (f) => edit && edit[f] != null ? (f === "weightKg" ? edit[f] : toDisplayLen(edit[f])) : "";
  const chip = (field, isLength = true) => {
    const d = measurementDelta(field);
    if (d == null) return "";
    const text = isLength ? fmtDeltaLen(d) : `${d > 0 ? "+" : ""}${d} kg`;
    const cls = d === 0 ? "" : (field === "upperArmCm" || field === "chestCm" || field === "thighCm")
      ? (d > 0 ? "up-good" : "down") : (d < 0 ? "down-good" : "up");
    return `<span class="delta-chip ${cls}" title="vs previous entry">${esc(text)}</span>`;
  };
  const rows = MEASURE_SITES.map((site) => `
    <button type="button" class="measure-row" data-measure-site="${site.id}">
      <span class="measure-name">${esc(site.label)}<span class="muted small-text"> · ${esc(site.hint)}</span></span>
      <span class="measure-val">${latest ? fmtLen(latest[site.id]) : "–"} ${chip(site.id)}</span>
    </button>`).join("");
  const whr = waistHipRatio(latest), whrPrev = waistHipRatio(prev);
  const history = [...measurements].reverse().slice(0, 26).map((m) => `<tr>
      <td><button type="button" class="link-btn" data-measure-edit="${m.date}">${esc(shortDate(m.date))}</button></td>
      <td>${m.weightKg ?? "–"}</td>${MEASURE_SITES.map((x) => `<td>${m[x.id] == null ? "–" : toDisplayLen(m[x.id])}</td>`).join("")}
      <td>${waistHipRatio(m) ?? "–"}</td></tr>`).join("");
  return `
  <p class="analysis-range">Weekly weight &amp; tape measurements · Sunday mornings</p>
  ${due || (stale && latest) ? `<div class="card sunday-card"><h2>📏 ${due ? "Sunday check-in" : "Measurements due"}</h2>
    <p>${latest ? `Last recorded ${esc(shortDate(latest.date))}.` : "Nothing recorded yet."}
    Weigh yourself, then tape each site. Use a soft tape: snug on the skin, not tight.</p></div>` : ""}
  <div class="card">
    <div class="measure-head"><h2>${latest ? `Latest · ${esc(shortDate(latest.date))}` : "Body measurements"}</h2>
      <div class="unit-toggle" role="group" aria-label="Measurement unit">
        <button type="button" data-measure-unit="cm" class="${unit === "cm" ? "active" : ""}">cm</button>
        <button type="button" data-measure-unit="inches" class="${unit === "inches" ? "active" : ""}">inches</button>
      </div></div>
    <p class="muted">Use a soft tape: snug on the skin, not tight. Tap a measurement (or a tape ring) to change it.</p>
    <div class="body-layout">
      ${bodyDiagramSvg(latest)}
      <div class="measure-list">
        <button type="button" class="measure-row" data-measure-site="weightKg">
          <span class="measure-name">Weight</span>
          <span class="measure-val">${latest?.weightKg != null ? `${latest.weightKg} kg` : "–"} ${chip("weightKg", false)}</span>
        </button>
        ${rows}
        <div class="measure-row static"><span class="measure-name">Waist-hip ratio</span>
          <span class="measure-val">${whr ?? "–"}${whr != null && whrPrev != null
            ? ` <span class="delta-chip">${round(whr - whrPrev, 2) > 0 ? "+" : ""}${round(whr - whrPrev, 2)}</span>` : ""}</span></div>
        ${goals().targetWeightKg != null && latest?.weightKg != null
          ? `<p class="muted">${round(Math.abs(latest.weightKg - goals().targetWeightKg), 1)} kg ${latest.weightKg > goals().targetWeightKg ? "above" : "below"} your ${goals().targetWeightKg} kg target.</p>` : ""}
      </div>
    </div>
  </div>
  <div class="card"><h2>${edit ? `Edit ${esc(shortDate(edit.date))}` : "Add this week's measurements"}</h2>
    <label>Date <input id="measureDate" type="date" value="${formDate}" max="${todayKey()}"></label>
    <div class="grid2">
      <label>Weight (kg) <input id="measure-weightKg" type="number" min="20" max="400" step="0.1" value="${fv("weightKg")}" placeholder="kg"></label>
      ${MEASURE_SITES.map((x) => `<label>${esc(x.label)} (${unit === "inches" ? "in" : "cm"})
        <input id="measure-${x.id}" type="number" min="0" step="0.1" value="${fv(x.id)}" placeholder="${unit === "inches" ? "inches" : "cm"}"></label>`).join("")}
    </div>
    <div class="btn-row">
      <button type="button" class="btn primary" id="measureSave">${edit ? "Save changes" : "Save measurements"}</button>
      ${edit ? `<button type="button" class="btn" id="measureCancel">Cancel edit</button>
               <button type="button" class="btn danger-btn" id="measureDelete">Delete entry</button>` : ""}
    </div>
    <p class="muted" id="measureMessage" role="status"></p>
    ${analyseButton("body", "measurements")}
  </div>
  <div class="card"><h2>Trends</h2>
    <div class="trend-grid">
      ${trendSvg("weightKg", "Weight", "kg", false)}
      ${MEASURE_SITES.map((x) => trendSvg(x.id, x.label, unit === "inches" ? "in" : "cm")).join("")}
    </div>
  </div>
  <div class="card"><h2>History</h2>
    ${measurements.length ? `<div class="table-wrap"><table>
      <tr><th>Date</th><th>kg</th>${MEASURE_SITES.map((x) => `<th>${esc(x.label)}</th>`).join("")}<th>W/H</th></tr>
      ${history}</table></div>
      <p class="muted">Lengths in ${unit === "inches" ? "inches" : "cm"}. Tap a date to edit that entry.</p>`
      : '<p class="muted">Your weekly entries will build a history here.</p>'}
  </div>`;
}
function bindBodyAnalysis(root) {
  root.querySelectorAll("[data-measure-unit]").forEach((b) => {
    b.onclick = async () => { settings.measurementUnit = b.dataset.measureUnit; await persist(); renderDashboard(); };
  });
  root.querySelectorAll("[data-measure-site]").forEach((el) => {
    const focus = () => {
      const input = $(`measure-${el.dataset.measureSite}`);
      if (input) { input.scrollIntoView({ behavior: "smooth", block: "center" }); input.focus(); input.select?.(); }
    };
    el.onclick = focus;
    el.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); focus(); } };
  });
  root.querySelectorAll("[data-measure-edit]").forEach((b) => {
    b.onclick = () => { measureEditDate = b.dataset.measureEdit; renderDashboard(); };
  });
  const save = $("measureSave");
  if (save) save.onclick = async () => {
    const date = $("measureDate").value;
    if (!date || date > todayKey()) { $("measureMessage").textContent = "Pick a date up to today."; return; }
    const m = { date, weightKg: $("measure-weightKg").value === "" ? null : +$("measure-weightKg").value };
    for (const x of MEASURE_SITES) m[x.id] = fromDisplayLen($(`measure-${x.id}`).value);
    if (!upsertMeasurement(m)) { $("measureMessage").textContent = "Enter at least one plausible value."; return; }
    measureEditDate = null;
    await persist(); renderAll();
  };
  const cancel = $("measureCancel");
  if (cancel) cancel.onclick = () => { measureEditDate = null; renderDashboard(); };
  const del = $("measureDelete");
  if (del) del.onclick = async () => {
    if (!confirm(`Delete measurements for ${prettyDate(measureEditDate)}?`)) return;
    measurements = measurements.filter((m) => m.date !== measureEditDate);
    measureEditDate = null;
    await persist(); renderAll();
  };
}

function analysisPrompt(kind) {
  const ref = refFor();
  const caveat = "Glycemic-load figures are rough food-based estimates, not measured insulin or blood sugar. Give practical Indian-food fixes, no medical advice or supplement doses.";
  if (kind === "day") return aiPrompt();
  if (kind === "body") return `Please analyse my weekly body measurements from my Daily Accountability tracker. Comment on weight and tape-measurement trends, waist-hip ratio, and what to focus on next. No medical advice or diagnoses.\n\n${measurementsSummaryText()}${goals().targetWeightKg != null ? `\nTarget weight: ${goals().targetWeightKg} kg.` : ""}`;
  if (kind === "week") {
    const keys = Array.from({ length: 7 }, (_, i) => addDays(selectedDate, i - 6));
    const rows = analysisRows(keys);
    const logged = rows.filter((r) => r.loggedFood);
    const avg = avgNutrition(logged);
    const lines = rows.map((r) => `${shortDate(r.key)}: ${r.pct == null ? "not logged" : `${r.pct}% done`}` +
      (r.loggedFood ? `, ~${Math.round(r.nutrition.kcal)} kcal, ${round(r.nutrition.protein, 0)}g protein, GL ${round(r.nutrition.gl, 0)}` : "") +
      (r.entry ? `, ${r.entry.steps.toLocaleString()} steps, air-fried veggies ${r.entry.airFriedVeggies ? "had" : "missed"}` : ""));
    return `Please analyse my week from my Daily Accountability tracker (${shortDate(keys[0])} – ${shortDate(keys.at(-1))}). Give: patterns you see, what went well, what was low, and 3-4 practical fixes for next week. ${caveat}\n\n${lines.join("\n")}\n\nAverages over ${logged.length} days with logged food: ${Math.round(avg.kcal)} kcal, protein ${round(avg.protein, 1)}g, fibre ${round(avg.fibre, 1)}g, glycemic load ${round(avg.gl, 1)} (reference ~${ref.kcal} kcal, ${ref.protein}g protein, GL guide ${ref.glLimit}).\n\n${measurementsSummaryText()}`;
  }
  const ym = analysisMonth || selectedDate.slice(0, 7);
  const [y, m] = ym.split("-").map(Number);
  const keys = Array.from({ length: new Date(y, m, 0).getDate() },
    (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`);
  const rows = analysisRows(keys);
  const present = rows.filter((r) => r.entry);
  const logged = rows.filter((r) => r.loggedFood);
  const avg = avgNutrition(logged);
  const wc = weightChange(rows);
  return `Please analyse my month from my Daily Accountability tracker (${monthLabel(ym)}). Give: consistency patterns, what went well, what was low, and 3-4 practical fixes for next month. ${caveat}\n\nLogged ${present.length} days (${logged.length} with food). Average completion ${present.length ? Math.round(avgOf(present, (r) => r.pct)) : 0}%. Air-fried veggies before lunch on ${present.filter((r) => r.entry.airFriedVeggies).length} of ${present.length} logged days. Steps total ${present.reduce((s, r) => s + r.entry.steps, 0).toLocaleString()}.${wc ? ` Weight ${wc.first.entry.body.weightKg} kg → ${wc.last.entry.body.weightKg} kg (${wc.delta > 0 ? "+" : ""}${wc.delta} kg).` : ""}\n\nAverages over days with logged food: ${Math.round(avg.kcal)} kcal, protein ${round(avg.protein, 1)}g, fibre ${round(avg.fibre, 1)}g, glycemic load ${round(avg.gl, 1)} (reference ~${ref.kcal} kcal, ${ref.protein}g protein, GL guide ${ref.glLimit}).\n\n${measurementsSummaryText()}`;
}

function renderDashboard() {
  const root = $("dashboardRoot"); if (!root) return;
  document.querySelectorAll("[data-analysis-tab]").forEach((b) => {
    const active = b.dataset.analysisTab === analysisTab;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", String(active));
  });
  root.innerHTML = analysisTab === "week" ? renderWeekAnalysis()
    : analysisTab === "month" ? renderMonthAnalysis()
    : analysisTab === "body" ? renderBodyAnalysis()
    : renderDayAnalysis();
  if (analysisTab === "body") bindBodyAnalysis(root);
  bindAnalyseButtons(root);
  root.querySelectorAll("[data-month-nav]").forEach((b) => {
    b.onclick = () => {
      const [y, m] = (analysisMonth || selectedDate.slice(0, 7)).split("-").map(Number);
      const d = new Date(y, m - 1 + Number(b.dataset.monthNav), 15);
      analysisMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      renderDashboard();
    };
  });
  root.querySelectorAll("[data-heat-day]").forEach((b) => {
    b.onclick = () => { selectedDate = b.dataset.heatDay; analysisTab = "day"; renderAll(); };
  });
}

// ------------------------------------------------------------------ summaries & export
const mark = (score) => (score >= 1 ? "✅" : score > 0 ? "⚠️" : "❌");
function mealSummaryLine(def, meal) {
  const parts = [...meal.chips];
  for (const d of meal.dishes) parts.push(d.servings === 1 ? d.name : `${d.name} ×${d.servings}`);
  if (meal.rotis > 0) parts.push(`Rotis: ${meal.rotis}`);
  if (meal.katoris > 0) parts.push(`Chutney/sabzi: ${meal.katoris} katori`);
  if (meal.notes) parts.push(meal.notes);
  return parts.join(", ");
}
function buildSummary(key = selectedDate, opts = {}) {
  const d = getDay(key); const g = goals();
  const { pct, done, total, scores } = completion(d);
  const scoreOf = (id) => scores.find((s) => s.id === id)?.score ?? 0;
  const workoutParts = [];
  if (d.workout.types.includes("running")) workoutParts.push(`Running${d.workout.runKm ? ` ${d.workout.runKm} km` : ""}`);
  if (d.workout.types.includes("functional")) workoutParts.push("Functional training");
  if (d.workout.types.includes("strength")) workoutParts.push("Strength training");
  if (d.workout.types.includes("burpees")) workoutParts.push(`Burpees: ${d.workout.burpees}`);
  if (d.workout.notes) workoutParts.push(d.workout.notes);
  const lines = [
    `🌟 Daily Accountability Checklist — ${prettyDate(key)}`,
    `• Wake up, hot water - ${d.hotWater}/${g.hotWaterGoal} glasses ${mark(scoreOf("hotWater"))}`,
    `• Detox water (jeera water) ${mark(scoreOf("jeera"))}`,
  ];
  for (const def of MEALS) {
    const meal = d.meals[def.id];
    const text = mealSummaryLine(def, meal);
    if (def.id === "lunch") {
      lines.push(`• Air fried veggies (before lunch) - ${d.airFriedVeggies ? "had ✅" : "not had ❌"}`);
      lines.push(`• Lunch - ${text || "not logged"} ${mark(scoreOf("lunch"))}`);
    } else if (def.optional) {
      lines.push(`• ${def.label} - ${text || "skipped"} (optional)`);
    } else {
      lines.push(`• ${def.label} - ${text || "not logged"} ${mark(scoreOf(def.id))}`);
    }
  }
  lines.push(
    `• Workout - ${workoutParts.join(", ") || "not done"} (optional)`,
    `• Calf raises - ${d.calfRaises}/${g.breaksGoal} times ${d.calfRaises >= g.breaksGoal ? "✅" : d.calfRaises > 0 ? "⚠️" : "(optional)"}`,
    `• Eye blinking breaks - ${d.eyeBlinking}/${g.breaksGoal} times ${d.eyeBlinking >= g.breaksGoal ? "✅" : d.eyeBlinking > 0 ? "⚠️" : "(optional)"}`,
    `• Supplements ${d.supplements ? "✅" : "(optional)"}`,
    `• Steps - ${d.steps.toLocaleString()} ${mark(scoreOf("steps"))}`,
    `• Handful of soaked nuts ${d.soakedNuts ? "✅" : "(optional)"}`,
    `• Night detox ${mark(scoreOf("nightDetox"))}`,
    `• Meditation ${mark(scoreOf("meditation"))}`,
    `• Yoga Nidra ${mark(scoreOf("yogaNidra"))}`,
  );
  // Measurements/weight go to the buddy ONLY with explicit checkbox consent.
  if (settings.includeMeasurementsInSummary === true && opts.measurements !== false) {
    const mLine = measurementSummaryLine(key);
    if (mLine) lines.push(mLine);
  }
  if (d.mood) lines.push(`• Mood ${d.mood}`);
  const n = dayNutrition(d).total;
  if (n.kcal > 0) lines.push(`• Est. ${Math.round(n.kcal)} kcal · ${round(n.protein, 1)}g protein · glycemic load ${round(n.gl, 1)}`);
  lines.push(`Done: ${done}/${total} items, ${pct}% overall`);
  return lines.join("\n");
}
function weeklySummary() {
  const parts = [];
  for (let i = 6; i >= 0; i--) {
    const key = addDays(selectedDate, -i);
    if (entries.has(key)) parts.push(buildSummary(key, { measurements: false })); // once, in today's summary
  }
  const { streak, weekScore } = streakAndWeek();
  return `${parts.join("\n\n")}\n\nStreak: ${streak} days · Week score: ${weekScore}%`;
}
function csvExport() {
  const header = ["Date", "Completion %", "Items done", "Hot water", "Jeera water",
    ...MEALS.flatMap((m) => [m.label, `${m.label} kcal`, `${m.label} protein g`]),
    "Air fried veggies (before lunch)", "Sautéed vegetables", "Rotis (lunch)", "Rotis (dinner)", "Steps", "Workout", "Running (km)", "Burpees",
    "Calf raise rounds", "Eye blinking rounds", "Supplements", "Soaked nuts", "Neuro mints",
    "Night detox", "Meditation", "Yoga Nidra", "Weight (kg)", "Waist (cm)", "Hips (cm)", "Chest (cm)",
    "Arms (cm)", "Thighs (cm)", "Neck (cm)", "Upper arm (cm)", "Thigh (cm)", "Waist-hip ratio", "Mood", "Calories", "Protein g", "Carbs g", "Fat g", "Fibre g",
    "Iron mg", "Calcium mg", "Vitamin C mg", "Vitamin B12 mcg", "Vitamin B6 mg", "Caffeine mg", "Est. glycemic load"];
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [...entries.keys()].sort().map((key) => {
    const d = entries.get(key); const { pct, done } = completion(d);
    const { perMeal, total } = dayNutrition(d);
    return [key, pct, done, d.hotWater, d.jeeraWater ? "yes" : "no",
      ...MEALS.flatMap((def) => [mealSummaryLine(def, d.meals[def.id]),
        Math.round(perMeal[def.id].kcal), round(perMeal[def.id].protein, 1)]),
      d.airFriedVeggies ? "yes" : "no",
      (d.meals.lunch.chips.includes("Sautéed vegetables")
        || d.meals.lunch.dishes.some((x) => /^sautéed vegetables$/i.test(x.name))) ? "yes" : "no",
      d.meals.lunch.rotis, d.meals.dinner.rotis,
      d.steps, d.workout.types.join("; "), d.workout.runKm ?? "", d.workout.burpees,
      d.calfRaises, d.eyeBlinking, d.supplements ? "yes" : "no", d.soakedNuts ? "yes" : "no",
      d.neuroMints, d.nightDetox ? "yes" : "no", d.meditation ? "yes" : "no", d.yogaNidra ? "yes" : "no",
      d.body.weightKg ?? "", d.body.waistCm ?? "", d.body.hipsCm ?? "", d.body.chestCm ?? "",
      d.body.armsCm ?? "", d.body.thighsCm ?? "",
      ...(() => { const m = measurements.find((x) => x.date === key);
        return [m?.neckCm ?? "", m?.upperArmCm ?? d.body.armsCm ?? "", m?.thighCm ?? d.body.thighsCm ?? "",
                waistHipRatio(m) ?? (d.body.waistCm && d.body.hipsCm ? round(d.body.waistCm / d.body.hipsCm, 2) : "")]; })(),
      d.mood ?? "",
      Math.round(total.kcal), round(total.protein, 1), round(total.carbs, 1), round(total.fat, 1),
      round(total.fibre, 1), round(total.iron, 1), Math.round(total.calcium), Math.round(total.vitC),
      round(total.b12, 2), round(total.b6, 2), Math.round(total.caffeine), round(total.gl, 1),
    ].map(q).join(",");
  });
  download("daily-accountability.csv", "\uFEFF" + [header.map(q).join(","), ...rows].join("\n"), "text/csv");
}
function aiPrompt() {
  const d = day(); const { total } = dayNutrition(d);
  return `Please analyse my day from my Daily Accountability tracker. Give: what went well, what was low, likely sugar/insulin peak times and which meals caused them, and 3-4 practical fixes using Indian foods. Note that glycemic-load figures are rough food-based estimates, not measured insulin or blood sugar.\n\n${buildSummary()}\n\nMeal times: ${MEALS.map((m) => `${m.label} ${d.meals[m.id].time}`).join(", ")}\nEstimated totals: ${Math.round(total.kcal)} kcal, protein ${round(total.protein, 1)}g, carbs ${round(total.carbs, 1)}g, fat ${round(total.fat, 1)}g, fibre ${round(total.fibre, 1)}g, glycemic load ${round(total.gl, 1)}.`;
}

// ------------------------------------------------------------------ settings & events
function syncMeasurementCheckbox() {
  const on = settings.includeMeasurementsInSummary === true;
  for (const id of ["includeMeasurements", "setIncludeMeasurements"]) {
    const el = $(id); if (el) el.checked = on;
  }
}
async function setIncludeMeasurements(on) {
  settings.includeMeasurementsInSummary = on === true;
  syncMeasurementCheckbox();
  const preview = $("summaryPreview");
  if (preview) preview.textContent = buildSummary();
  try { await persist(); } catch { /* preference applies this session */ }
}
function fillSettingsForm() {
  $("setBuddyWhatsapp").value = settings.buddyWhatsapp;
  $("setBuddyEmail").value = settings.buddyEmail;
  $("setStepsGoal").value = settings.goals.stepsGoal;
  $("setHotWaterGoal").value = settings.goals.hotWaterGoal;
  $("setBreaksGoal").value = settings.goals.breaksGoal;
  $("setTargetWeight").value = settings.goals.targetWeightKg ?? "";
  $("setReference").value = settings.goals.reference;
  $("setMilestoneNotifications").checked = settings.milestoneNotifications !== false;
  $("setIncludeMeasurements").checked = settings.includeMeasurementsInSummary === true;
  syncMeasurementCheckbox();
  const list = $("customDishList");
  if (list) {
    list.innerHTML = "";
    const dishes = settings.customDishes || [];
    if (!dishes.length) list.innerHTML = '<p class="muted small-text">No custom dishes yet.</p>';
    for (const dish of dishes) {
      const row = document.createElement("div"); row.className = "dish-row";
      row.innerHTML = `<span class="name">${esc(dish.name)} <span class="muted small-text">${esc(dish.serving)} · ~${dish.kcal} kcal</span></span>`;
      const del = document.createElement("button"); del.type = "button";
      del.className = "btn small ghost"; del.textContent = "Delete";
      del.onclick = async () => {
        settings.customDishes = settings.customDishes.filter((d) => d.name !== dish.name);
        try { await saveSettings(); } catch { /* keep local removal */ }
        fillSettingsForm(); renderAll();
      };
      row.appendChild(del); list.appendChild(row);
    }
  }
}
function readSettingsForm() {
  settings = { ...settings,
    buddyWhatsapp: $("setBuddyWhatsapp").value.trim(),
    buddyEmail: $("setBuddyEmail").value.trim(),
    milestoneNotifications: $("setMilestoneNotifications").checked,
    includeMeasurementsInSummary: $("setIncludeMeasurements").checked,
    goals: {
      stepsGoal: Math.max(0, +$("setStepsGoal").value || 5000),
      hotWaterGoal: Math.max(0, +$("setHotWaterGoal").value || 2),
      breaksGoal: Math.max(0, +$("setBreaksGoal").value || 10),
      targetWeightKg: $("setTargetWeight").value === "" ? null : +$("setTargetWeight").value,
      reference: $("setReference").value === "female" ? "female" : "male",
    },
  };
}
function bindStaticEvents() {
  document.querySelectorAll("[data-analysis-tab]").forEach((b) => {
    b.onclick = () => {
      analysisTab = b.dataset.analysisTab;
      if (analysisTab === "month" && !analysisMonth) analysisMonth = selectedDate.slice(0, 7);
      renderDashboard();
    };
  });
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.onclick = () => {
      document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
      for (const name of ["checklist", "dashboard", "send", "settings"])
        $(`tab-${name}`).classList.toggle("hidden", name !== tab.dataset.tab);
      if (tab.dataset.tab === "dashboard") renderDashboard();
      if (tab.dataset.tab === "send") $("summaryPreview").textContent = buildSummary();
      window.scrollTo({ top: 0, behavior: "smooth" });
    };
  });
  $("prevDay").onclick = () => { selectedDate = addDays(selectedDate, -1); renderAll(); };
  $("nextDay").onclick = () => {
    if (selectedDate < todayKey()) { selectedDate = addDays(selectedDate, 1); renderAll(); }
  };
  $("todayBtn").onclick = () => { selectedDate = todayKey(); renderAll(); };
  $("datePicker").onchange = (e) => {
    if (e.target.value && e.target.value <= todayKey()) { selectedDate = e.target.value; renderAll(); }
  };
  $("welcomeDismiss").onclick = async () => {
    settings.onboarded = true;
    $("welcomeCard").classList.add("hidden");
    try { await persist(); } catch { /* welcome simply reappears next time */ }
  };
  $("saveSettingsBtn").onclick = async () => {
    readSettingsForm();
    try { await saveSettings(); $("settingsMessage").textContent = "Settings saved."; renderAll(); }
    catch (e) { $("settingsMessage").textContent = `Could not save: ${e.message}`; }
  };
  $("whatsappBtn").onclick = () => {
    readSettingsForm();
    const digits = settings.buddyWhatsapp.replace(/\D/g, "");
    const number = digits.length === 10 ? `91${digits}` : digits;
    const url = number
      ? `https://wa.me/${number}?text=${encodeURIComponent(buildSummary())}`
      : `https://wa.me/?text=${encodeURIComponent(buildSummary())}`;
    window.open(url, "_blank", "noopener");
  };
  $("emailBtn").onclick = () => {
    readSettingsForm();
    const subject = encodeURIComponent(`Daily Accountability — ${prettyDate(selectedDate)}`);
    const body = encodeURIComponent(`${buildSummary()}\n\n--- Weekly ---\n${weeklySummary()}`);
    location.href = `mailto:${encodeURIComponent(settings.buddyEmail)}?subject=${subject}&body=${body}`;
  };
  $("copySummaryBtn").onclick = async () => { await navigator.clipboard.writeText(buildSummary()); alert("Summary copied."); };
  $("includeMeasurements").onchange = (e) => setIncludeMeasurements(e.target.checked);
  $("setIncludeMeasurements").onchange = (e) => setIncludeMeasurements(e.target.checked);
  const sendAnalyse = $("analyseBtn");
  if (sendAnalyse) {
    sendAnalyse.textContent = `✨ Analyse day with ${analyseName()}`;
    bindAnalyseButtons(document);
  }
  $("csvBtn").onclick = csvExport;
  $("backupBtn").onclick = () => download("daily-accountability-backup.json",
    JSON.stringify({ version: 2, settings, entries: Object.fromEntries(entries), measurements }, null, 2), "application/json");
  $("importInput").onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const raw = JSON.parse(await file.text());
      if (!raw || typeof raw !== "object" || typeof raw.entries !== "object") throw new Error("Not a tracker backup file.");
      if (raw.settings && typeof raw.settings === "object") {
        settings = sanitizeSettings(raw.settings);
        fillSettingsForm(); await saveSettings();
      }
      for (const [key, value] of Object.entries(raw.entries)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(key)) entries.set(key, sanitizeDay(value));
      }
      if (Array.isArray(raw.measurements))
        measurements = sanitizeMeasurements([...measurements, ...raw.measurements]);
      else if (!measurements.length) measurements = measurementsFromEntries();
      await persist();
      selectedDate = todayKey(); renderAll();
      alert("Backup imported.");
    } catch (err) { alert(`Import failed: ${err.message}`); }
    e.target.value = "";
  };
  $("clearDayBtn").onclick = async () => {
    if (!confirm(`Clear ${prettyDate(selectedDate)}? Body measurements are kept.`)) return;
    const body = day().body;
    entries.set(selectedDate, { ...emptyDay(), body });
    changed();
  };
  $("eraseAllBtn").onclick = async () => {
    if (!confirm("Erase ALL your tracker entries and settings? This cannot be undone.")) return;
    try {
      await storage.delete(STORAGE_KEY);
      await storage.delete(LEGACY_KEY);
      entries = new Map(); measurements = []; measureEditDate = null;
      settings = structuredClone(DEFAULT_SETTINGS);
      fillSettingsForm(); renderAll(); alert("All tracker data erased.");
    } catch (e) { alert(`Erase failed: ${e.message}`); }
  };
}

init();
