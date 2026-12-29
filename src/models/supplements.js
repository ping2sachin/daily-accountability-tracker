// Supplement model: built-in catalogue with typical strengths, user-editable
// strengths, custom supplements, and the daily supplement log.
// Strengths below are common label strengths, NOT dose recommendations —
// users edit them to match their own label and follow their doctor's advice.
// Nutrient keys match src/services/nutrition.js (vitD IU, vitK2 mcg,
// vitC/iron/calcium/zinc/magnesium mg, b12 mcg, epa/dha mg, collagen g).
export const SUPPLEMENT_CATALOG = [
  { id: "vitamin-d3", name: "Vitamin D3", strength: 2000, unit: "IU", serving: "1 softgel/tablet",
    nutrients: { vitD: 2000 } },
  { id: "vitamin-k2-mk7", name: "Vitamin K2 (MK-7)", strength: 100, unit: "mcg", serving: "1 tablet",
    nutrients: { vitK2: 100 } },
  { id: "vitamin-d3-k2", name: "Vitamin D3 + K2 (MK-7)", strength: 600, unit: "IU D3 + 55 mcg K2", serving: "1 softgel/tablet",
    nutrients: { vitD: 600, vitK2: 55 } },
  { id: "vitamin-c", name: "Vitamin C", strength: 500, unit: "mg", serving: "1 tablet",
    nutrients: { vitC: 500 } },
  { id: "collagen", name: "Collagen peptides", strength: 10, unit: "g", serving: "1 scoop",
    nutrients: { collagen: 10, protein: 10, kcal: 40 } },
  { id: "omega-3", name: "Omega-3 (fish/algal oil)", strength: 600, unit: "mg EPA+DHA", serving: "1 softgel",
    nutrients: { epa: 360, dha: 240, fat: 1, kcal: 10 } },
  { id: "magnesium", name: "Magnesium", strength: 176, unit: "mg elemental", serving: "1 tablet",
    nutrients: { magnesium: 176 } },
  { id: "vitamin-b12", name: "Vitamin B12", strength: 1500, unit: "mcg", serving: "1 tablet",
    nutrients: { b12: 1500 } },
  { id: "iron", name: "Iron", strength: 30, unit: "mg elemental", serving: "1 tablet",
    nutrients: { iron: 30 } },
  { id: "calcium", name: "Calcium", strength: 500, unit: "mg elemental", serving: "1 tablet",
    nutrients: { calcium: 500 } },
  { id: "zinc", name: "Zinc", strength: 15, unit: "mg elemental", serving: "1 tablet",
    nutrients: { zinc: 15 } },
  { id: "multivitamin", name: "Multivitamin", strength: 1, unit: "tablet", serving: "1 tablet",
    // A typical broad multivitamin label; edit to match yours.
    nutrients: { vitD: 1000, vitC: 80, b12: 2.4, b6: 1.7, folate: 400, vitA: 900, vitE: 15,
                 iron: 8, calcium: 200, magnesium: 100, zinc: 11 } },
  { id: "whey-protein", name: "Whey / protein powder", strength: 24, unit: "g protein", serving: "1 scoop",
    nutrients: { protein: 24, carbs: 3, fat: 1.5, kcal: 120, calcium: 120 } },
];

// Time-of-day schedule: the daily checklist is grouped Morning/Lunch/
// Dinner/Night. A schedule entry points at a catalogue/custom supplement;
// the same supplement may appear in several slots (e.g. omega-3 at lunch
// and dinner) and each ticked slot counts its per-dose nutrients.
export const SUPPLEMENT_TIMES = [
  { id: "morning", label: "Morning", hint: "with breakfast" },
  { id: "lunch", label: "Lunch", hint: "with food" },
  { id: "dinner", label: "Dinner", hint: "with food" },
  { id: "night", label: "Night", hint: "before sleep" },
];
const TIME_IDS = SUPPLEMENT_TIMES.map((t) => t.id);

// Generic example schedule (typical label strengths, editable/deletable in
// Settings; nothing is auto-ticked). Not a recommendation to take these.
export const DEFAULT_SUPPLEMENT_SCHEDULE = [
  { entryId: "morning-vitamin-b12", supplementId: "vitamin-b12", timeOfDay: "morning", note: "with breakfast" },
  { entryId: "lunch-vitamin-d3-k2", supplementId: "vitamin-d3-k2", timeOfDay: "lunch", note: "with fattiest meal" },
  { entryId: "lunch-omega-3", supplementId: "omega-3", timeOfDay: "lunch", note: "with food" },
  { entryId: "dinner-omega-3", supplementId: "omega-3", timeOfDay: "dinner", note: "with food" },
  { entryId: "night-magnesium", supplementId: "magnesium", timeOfDay: "night", note: "1-2 hours before sleep" },
];

// settings.supplementSchedule; undefined/null (older saves) -> default
// example schedule, an explicit [] stays empty (user cleared it).
export function sanitizeSupplementSchedule(raw) {
  if (!Array.isArray(raw)) return structuredClone(DEFAULT_SUPPLEMENT_SCHEDULE);
  const seen = new Set(); const out = [];
  for (const e of raw.slice(0, 50)) {
    if (!e || typeof e !== "object") continue;
    const supplementId = String(e.supplementId ?? e.id ?? "").trim().slice(0, 60);
    if (!supplementId) continue;
    const timeOfDay = TIME_IDS.includes(e.timeOfDay) ? e.timeOfDay : "morning";
    let entryId = String(e.entryId ?? "").trim().slice(0, 80)
      || `${timeOfDay}-${supplementId}`;
    if (seen.has(entryId)) entryId = `${entryId}-${out.length + 1}`;
    seen.add(entryId);
    out.push({ entryId, supplementId, timeOfDay,
               note: String(e.note ?? "").trim().slice(0, 80) });
  }
  return out;
}

// Schedule resolved against catalogue/custom defs, grouped in time order.
// Entries whose supplement was deleted are skipped here (log history stays).
export function groupedSupplementSchedule(settings) {
  const defs = new Map(allSupplements(settings).map((d) => [d.id, d]));
  return SUPPLEMENT_TIMES.map((time) => ({
    ...time,
    entries: sanitizeSupplementSchedule(settings?.supplementSchedule)
      .filter((e) => e.timeOfDay === time.id && defs.has(e.supplementId))
      .map((e) => ({ ...e, def: defs.get(e.supplementId) })),
  })).filter((g) => g.entries.length);
}

const NUTRIENT_KEYS = ["kcal", "protein", "carbs", "fat", "fibre", "gl", "iron", "calcium",
  "vitC", "b12", "b6", "caffeine", "vitD", "vitK2", "magnesium", "zinc", "potassium",
  "sodium", "folate", "vitA", "vitE", "epa", "dha", "collagen"];
const num = (v, max) => Math.max(0, Math.min(max, Number.isFinite(+v) ? +v : 0));

export function sanitizeNutrients(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const k of NUTRIENT_KEYS) if (raw[k] != null && Number.isFinite(+raw[k])) out[k] = num(raw[k], 100000);
  return out;
}

// Custom supplements the user added (settings.customSupplements).
export function sanitizeCustomSupplements(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set(); const out = [];
  for (const s of raw.slice(0, 50)) {
    if (!s || typeof s !== "object") continue;
    const name = String(s.name ?? "").trim().slice(0, 60);
    if (!name) continue;
    const id = String(s.id ?? "").trim().slice(0, 60)
      || `custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    if (seen.has(id) || SUPPLEMENT_CATALOG.some((c) => c.id === id)) continue;
    seen.add(id);
    out.push({
      id, name,
      strength: num(s.strength, 100000) || 1,
      unit: String(s.unit ?? "serving").trim().slice(0, 30) || "serving",
      serving: String(s.serving ?? "1 serving").trim().slice(0, 40) || "1 serving",
      nutrients: sanitizeNutrients(s.nutrients),
      custom: true,
    });
  }
  return out;
}

// Per-user strength overrides (settings.supplementStrengths: { id: strength }).
export function sanitizeSupplementStrengths(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, v] of Object.entries(raw).slice(0, 100))
    if (Number.isFinite(+v) && +v > 0) out[String(id).slice(0, 60)] = num(v, 100000);
  return out;
}

// Catalogue + custom, with the user's edited strengths applied. Nutrients
// scale proportionally with strength (e.g. D3 2000 -> 1000 IU halves vitD).
export function allSupplements(settings) {
  const strengths = settings?.supplementStrengths || {};
  const scale = (def) => {
    const strength = strengths[def.id];
    if (!strength || strength === def.strength) return { ...def };
    const f = strength / def.strength;
    const nutrients = {};
    for (const [k, v] of Object.entries(def.nutrients)) nutrients[k] = v * f;
    return { ...def, strength, nutrients };
  };
  return [...SUPPLEMENT_CATALOG.map(scale),
          ...sanitizeCustomSupplements(settings?.customSupplements).map(scale)];
}

export function supplementById(settings, id) {
  return allSupplements(settings).find((s) => s.id === id) || null;
}

// Daily log entries: [{ id, name, qty, slotId?, timeOfDay? }] — qty in
// servings (0.5 steps). slotId ties a tick to one schedule slot, so the
// same supplement ticked at lunch and dinner counts twice; legacy entries
// without a slot still count once.
// The name is snapshotted so history stays readable if a custom def is deleted.
export function sanitizeSupplementLog(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const e of raw.slice(0, 30)) {
    if (!e || typeof e !== "object") continue;
    const id = String(e.id ?? "").trim().slice(0, 60);
    if (!id) continue;
    const qty = Math.max(0.5, Math.min(10, Number.isFinite(+e.qty) ? +e.qty : 1));
    const entry = { id, name: String(e.name ?? id).trim().slice(0, 60) || id, qty };
    const slotId = String(e.slotId ?? "").trim().slice(0, 80);
    if (slotId) entry.slotId = slotId;
    if (TIME_IDS.includes(e.timeOfDay)) entry.timeOfDay = e.timeOfDay;
    out.push(entry);
  }
  return out;
}

// Per-entry supplement contributions for the Analyse Sources view. A deleted
// custom def stays readable with unknown nutrients, never invented values.
export function supplementLogItems(log, settings) {
  const defs = new Map(allSupplements(settings).map((s) => [s.id, s]));
  const timeLabel = Object.fromEntries(SUPPLEMENT_TIMES.map((t) => [t.id, t.label]));
  return sanitizeSupplementLog(log).map((entry) => {
    const def = defs.get(entry.id);
    const nutrition = {};
    if (def) for (const [k, v] of Object.entries(def.nutrients))
      nutrition[k] = v * entry.qty;
    return { kind: "supplement", id: entry.id, name: entry.name,
             detail: [timeLabel[entry.timeOfDay], `${entry.qty} serving${entry.qty === 1 ? "" : "s"}`]
               .filter(Boolean).join(" · "),
             qty: entry.qty, timeOfDay: entry.timeOfDay || null,
             nutrition, unknown: !def };
  });
}

// Nutrients contributed by a day's supplement log, keyed like food nutrition.
export function supplementLogNutrition(log, settings) {
  const total = {};
  for (const item of supplementLogItems(log, settings))
    for (const [k, v] of Object.entries(item.nutrition))
      total[k] = (total[k] || 0) + v;
  return total;
}
