// DishRepository implementation: built-in + custom dishes, alias-aware search.
import { DISHES, DISH_BY_NAME, MICRO_KEYS } from "../models/dishes.js";
export function createDishRepository(ctx) {
  const { $, persist, storage } = ctx;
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
        // Optional known micros; absent fields stay unknown (gap), not guessed.
        ...(d.micros && typeof d.micros === "object"
          ? { micros: Object.fromEntries(MICRO_KEYS
              .filter((k) => d.micros[k] != null && Number.isFinite(+d.micros[k]))
              .map((k) => [k, num(d.micros[k], 100000)])) }
          : {}),
        ...(d.sourceNote ? { sourceNote: String(d.sourceNote).slice(0, 300) } : {}),
      });
    }
    return out;
  }
  const allDishes = () => [...(ctx.state.settings.customDishes || []), ...DISHES];
  function dishByName(name) {
    const key = String(name ?? "").toLowerCase();
    return (ctx.state.settings.customDishes || []).find((d) => d.name.toLowerCase() === key)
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
  return { sanitizeCustomDishes, dishByName, searchDishes, allDishes, SEARCH_SYNONYMS, normalizeText };
}
