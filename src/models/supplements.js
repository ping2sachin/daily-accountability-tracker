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
  { id: "vitamin-d3-k2", name: "Vitamin D3 + K2 (MK-7)", strength: 2000, unit: "IU D3 + 100 mcg K2", serving: "1 softgel/tablet",
    nutrients: { vitD: 2000, vitK2: 100 } },
  { id: "vitamin-c", name: "Vitamin C", strength: 500, unit: "mg", serving: "1 tablet",
    nutrients: { vitC: 500 } },
  { id: "collagen", name: "Collagen peptides", strength: 10, unit: "g", serving: "1 scoop",
    nutrients: { collagen: 10, protein: 10, kcal: 40 } },
  { id: "omega-3", name: "Omega-3 (fish/algal oil)", strength: 600, unit: "mg EPA+DHA", serving: "1 softgel",
    nutrients: { epa: 360, dha: 240, fat: 1, kcal: 10 } },
  { id: "magnesium", name: "Magnesium", strength: 250, unit: "mg elemental", serving: "1 tablet",
    nutrients: { magnesium: 250 } },
  { id: "vitamin-b12", name: "Vitamin B12", strength: 1000, unit: "mcg", serving: "1 tablet",
    nutrients: { b12: 1000 } },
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

// Daily log entries: [{ id, name, qty }] — qty in servings (0.5 steps).
// The name is snapshotted so history stays readable if a custom def is deleted.
export function sanitizeSupplementLog(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const e of raw.slice(0, 30)) {
    if (!e || typeof e !== "object") continue;
    const id = String(e.id ?? "").trim().slice(0, 60);
    if (!id) continue;
    const qty = Math.max(0.5, Math.min(10, Number.isFinite(+e.qty) ? +e.qty : 1));
    out.push({ id, name: String(e.name ?? id).trim().slice(0, 60) || id, qty });
  }
  return out;
}

// Nutrients contributed by a day's supplement log, keyed like food nutrition.
export function supplementLogNutrition(log, settings) {
  const total = {};
  const defs = new Map(allSupplements(settings).map((s) => [s.id, s]));
  for (const entry of sanitizeSupplementLog(log)) {
    const def = defs.get(entry.id);
    if (!def) continue; // deleted custom def: log stays readable, nutrients unknown (not invented)
    for (const [k, v] of Object.entries(def.nutrients))
      total[k] = (total[k] || 0) + v * entry.qty;
  }
  return total;
}
