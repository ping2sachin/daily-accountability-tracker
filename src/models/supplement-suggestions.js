// Supplement suggestions (generic): dated cache of products researched by the
// user's own Muse on explicit tap, plus the request context handed to the
// host hook. INFORMATIONAL ONLY — not diagnosis, prescription or dosing
// advice; every suggestion must carry its rationale and cautions, and the
// user is told to check with their doctor/coach before buying. Prices and
// ratings are live only at research time and are cached with that date.
// Privacy: lab markers, nutrition averages and the supplement log are sent
// to the user's own Muse ONLY when they tap "Suggest supplements" (or copy
// the prompt themselves). Suggestions never enter the buddy summary or CSV.
import { BLOOD_MARKERS, latestMarkers, markerFlag, referenceRangeText } from "./bloodwork.js";

const text = (v, n) => String(v ?? "").slice(0, n);
const num = (v) => (v != null && v !== "" && Number.isFinite(+v) && +v >= 0 ? +v : null);
const httpsUrl = (v) => {
  try { const u = new URL(String(v ?? "")); return u.protocol === "https:" ? u.href.slice(0, 500) : ""; }
  catch { return ""; }
};

// One researched product. Unknown price/rating stay null (shown as "not
// verified"), never invented. Only https links survive sanitising.
export function sanitizeSuggestionItem(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = text(raw.name, 160).trim();
  if (!name) return null;
  const priceInr = num(raw.priceInr);
  const packDays = num(raw.packDays);
  let perDayInr = num(raw.perDayInr);
  if (perDayInr == null && priceInr != null && packDays > 0)
    perDayInr = Math.round((priceInr / packDays) * 100) / 100;
  return {
    name,
    retailer: text(raw.retailer, 60),
    strength: text(raw.strength, 120),
    pack: text(raw.pack, 80),
    packDays,
    priceInr,
    perDayInr,
    rating: num(raw.rating) != null && +raw.rating <= 5 ? +raw.rating : null,
    reviewCount: num(raw.reviewCount),
    url: httpsUrl(raw.url),
    why: text(raw.why, 400),
    caution: text(raw.caution, 400),
    priority: ["discuss-first", "optional", "skip-for-now"].includes(raw.priority)
      ? raw.priority : "optional",
  };
}

// Cached result of one research run. generatedAt is the research date shown
// next to every price; refresh replaces the whole cache.
export function sanitizeSupplementSuggestions(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.items)) return null;
  const items = raw.items.map(sanitizeSuggestionItem).filter(Boolean).slice(0, 12);
  if (!items.length) return null;
  return {
    generatedAt: /^\d{4}-\d{2}-\d{2}/.test(raw.generatedAt ?? "")
      ? String(raw.generatedAt).slice(0, 10) : null,
    summary: text(raw.summary, 800),
    cautions: Array.isArray(raw.cautions)
      ? raw.cautions.map((c) => text(c, 300)).filter(Boolean).slice(0, 8) : [],
    basedOn: text(raw.basedOn, 300),
    items,
  };
}

// Context for the host hook / copy-paste prompt. Markers with flags vs the
// range commonly printed on lab reports (untested listed separately so the
// researcher does not supplement blindly), recent nutrition averages with
// the logged-day count (sparse data must be called out, not overstated),
// and what the user already logs. No names, contacts or report files.
export function buildSuggestionRequest({ bloodWork, nutritionAverages = null,
                                         loggedDays = 0, supplementUsage = [],
                                         today = null } = {}) {
  const latest = latestMarkers(bloodWork || { reports: [] });
  const markers = [], untested = [];
  for (const m of BLOOD_MARKERS) {
    const entry = latest[m.id];
    if (!entry) { untested.push(m.label); continue; }
    markers.push({ id: m.id, label: m.label, value: entry.value, unit: m.unit,
      date: entry.date, commonRange: referenceRangeText(m),
      flag: markerFlag(m, entry.value) });
  }
  return {
    kind: "supplement-suggestions",
    requestedOn: today,
    markers,
    untestedMarkers: untested,
    nutrition: nutritionAverages
      ? { loggedDays, dailyAverages: nutritionAverages,
          note: loggedDays < 7
            ? "Food logging is sparse — treat macro/micro gaps as tentative."
            : "Averages over logged days only; micros are rough estimates." }
      : { loggedDays: 0, dailyAverages: null,
          note: "No usable food logging yet — do not infer gaps from food." },
    currentSupplements: supplementUsage.map((s) =>
      ({ name: text(s.name, 80), daysLogged: num(s.days), lastDate: s.lastDate || null })),
    instructions: [
      "Research current Indian retailer listings (e.g. HealthKart, Tata 1mg, Apollo, Amazon.in) for cheap, well-reviewed options tied to flagged markers or clear nutrition gaps.",
      "For each product give: name, retailer, strength per serving, pack size/days, price in INR, per-day cost, rating and review count, product URL, why it relates to a marker/gap, and cautions (interactions, upper limits, who should avoid).",
      "Informational only: no diagnosis, no prescription, no dose/duration instruction. Tell the user to confirm with their doctor/coach first, especially for very low values.",
      "Do not suggest a supplement merely because a marker is untested; suggest testing instead. Do not push products for markers already in range.",
      "Never invent a price, rating or stock status you could not verify; mark unverified fields as not verified.",
      "Do not buy anything or add to cart.",
    ],
  };
}

// Plain-text prompt for copies without a host hook (Claude/browser): the
// user reviews it and pastes it into their own assistant themselves.
export function suggestionPromptText(request) {
  const lines = [
    "Please research supplement options for me from Indian retailers (HealthKart, Tata 1mg, Apollo, Amazon.in) that are cheap and well reviewed, based on my latest lab markers and recent nutrition averages below.",
    "",
    "Latest lab markers (flag = outside the range commonly printed on lab reports; my lab's own range wins):",
    ...(request.markers.length
      ? request.markers.map((m) =>
          `- ${m.label}: ${m.value} ${m.unit} on ${m.date} (common range ${m.commonRange}${m.flag ? `, ${m.flag}` : ""})`)
      : ["- none recorded yet"]),
    `- Not tested: ${request.untestedMarkers.join(", ") || "none"}`,
    "",
    `Recent nutrition: ${request.nutrition.note}`,
    request.nutrition.dailyAverages
      ? `- Daily averages over ${request.nutrition.loggedDays} logged day(s): ${Object.entries(request.nutrition.dailyAverages).map(([k, v]) => `${k} ${v}`).join(", ")}`
      : "- No averages available.",
    `- Supplements I already log: ${request.currentSupplements.map((s) => s.name).join(", ") || "none"}`,
    "",
    "For each suggestion give product name, retailer, strength, pack size, price (INR), per-day cost, rating/review count, link, why it relates to a marker/gap, and cautions (interactions, upper limits).",
    "Informational only — no diagnosis or prescription; I will check with my doctor/coach before buying. Do not suggest supplements for untested or in-range markers, and never invent prices or ratings you could not verify.",
  ];
  return lines.join("\n");
}
