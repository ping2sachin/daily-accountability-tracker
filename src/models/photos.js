// Meal photo model: the canonical multi-photo shape + retention rules.
// Pure data/sanitisation only (no DOM, no storage) so it is unit-testable
// and shared by the day model, storage pruning and the photo controller.
//
// Canonical shape, per meal (every MEALS slot):
//   meal.photos: Array<MealPhoto>            (max MAX_MEAL_PHOTOS added;
//                                             migration never truncates)
//   MealPhoto = {
//     id: string,                            // stable per-photo id
//     createdAt: string|null,                // ISO timestamp, or null for
//                                            // legacy photos with no stamp
//     dataUrl: string|null,                  // compressed annotated JPEG
//                                            // (reference/Claude/browser)
//     url: string|null,                      // host URL (e.g. a Muse
//                                            // sandbox file) instead of data
//     dishes: [{ name, servings }],          // dishes seen in THIS photo
//     lines: string[],                       // annotation lines on the image
//   }
// Legacy single-photo shapes migrate into a one-item list with no data
// loss: meal.photo / meal.mealPhoto / meal.annotatedPhoto (object or
// string), meal.photoUrl / meal.annotatedPhotoUrl / meal.photoDataUrl,
// and photo objects using { src | annotatedUrl | annotatedDataUrl |
// originalUrl, takenAt | date | timestamp, dish | dishName } aliases.
// Photos are private: never in buddy summaries or exports (see SPEC.md).
export const MAX_MEAL_PHOTOS = 6;
export const PHOTO_RETENTION_DAYS = 7;
// Input guard before compression; a phone photo is normally well under this.
export const MAX_PHOTO_INPUT_BYTES = 20 * 1024 * 1024;
// Stored annotated image target after resize/re-encode (JPEG). Keeps a
// 6-photo meal and browser/Claude storage quotas manageable.
export const MAX_STORED_PHOTO_BYTES = 320 * 1024;
// Total stored photo payload (dataUrl characters) across all days in the
// reference build. Beyond this, adding a photo fails with a clear
// "storage full" message instead of silently dropping data on save.
export const MAX_TOTAL_PHOTO_CHARS = 4_500_000;

let idCounter = 0;
export function newPhotoId(now = Date.now()) {
  idCounter = (idCounter + 1) % 1e6;
  const rand = typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `photo-${now.toString(36)}-${idCounter}-${rand}`;
}

const isDataImage = (v) => typeof v === "string" && /^data:image\//i.test(v);
const isUrl = (v) => typeof v === "string" && /^(https?:|blob:|\/)/i.test(v);

function sanitizePhotoDishes(raw) {
  const list = Array.isArray(raw) ? raw
    : raw && typeof raw === "object" ? [raw]
    : typeof raw === "string" && raw ? [{ name: raw }] : [];
  return list
    .filter((d) => d && typeof d.name === "string" && d.name.trim())
    .slice(0, 20)
    .map((d) => ({ name: d.name.trim().slice(0, 120),
                   servings: Number.isFinite(+d.servings) && +d.servings > 0
                     ? Math.min(10, +d.servings) : 1 }));
}

// Coerce one raw photo (any legacy shape) into a MealPhoto, or null when
// there is nothing worth keeping (no image and no dish/label metadata).
export function sanitizeMealPhoto(raw, index = 0) {
  if (typeof raw === "string") raw = isDataImage(raw) ? { dataUrl: raw } : { url: raw };
  if (!raw || typeof raw !== "object") return null;
  const dataUrl = [raw.dataUrl, raw.annotatedDataUrl, raw.photoDataUrl]
    .find(isDataImage) || null;
  const url = [raw.url, raw.annotatedUrl, raw.photoUrl, raw.src, raw.originalUrl]
    .find((v) => isUrl(v) && !isDataImage(v)) || null;
  const dishes = sanitizePhotoDishes(
    raw.dishes ?? raw.dish ?? raw.dishName ?? raw.detectedDishes);
  const lines = Array.isArray(raw.lines)
    ? raw.lines.filter((l) => typeof l === "string").slice(0, 12)
        .map((l) => l.slice(0, 200))
    : [];
  if (!dataUrl && !url && !dishes.length && !lines.length) return null;
  const stamp = raw.createdAt ?? raw.takenAt ?? raw.timestamp ?? raw.date ?? null;
  const parsed = stamp != null ? new Date(stamp) : null;
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id.slice(0, 80)
      : `legacy-photo-${index}`,
    createdAt: parsed && !Number.isNaN(parsed.getTime())
      ? parsed.toISOString() : null,
    dataUrl, url, dishes, lines,
  };
}

// All photos for a raw meal, migrating legacy single-photo fields into the
// list. De-duplicated by id, then by image payload, so a photo stored both
// as meal.photo and inside meal.photos is kept exactly once. Never
// truncates: the MAX_MEAL_PHOTOS cap applies to adding, not to loading.
export function migrateMealPhotos(rawMeal) {
  if (!rawMeal || typeof rawMeal !== "object") return [];
  const candidates = [];
  if (Array.isArray(rawMeal.photos)) candidates.push(...rawMeal.photos);
  for (const key of ["photo", "mealPhoto", "annotatedPhoto"])
    if (rawMeal[key] != null) candidates.push(rawMeal[key]);
  const loose = {};
  if (rawMeal.photoDataUrl || rawMeal.annotatedPhotoDataUrl)
    loose.dataUrl = rawMeal.photoDataUrl || rawMeal.annotatedPhotoDataUrl;
  if (rawMeal.photoUrl || rawMeal.annotatedPhotoUrl)
    loose.url = rawMeal.annotatedPhotoUrl || rawMeal.photoUrl;
  if (Object.keys(loose).length) candidates.push(loose);
  const photos = [], seenIds = new Set(), seenImages = new Set();
  candidates.forEach((raw, i) => {
    const photo = sanitizeMealPhoto(raw, i);
    if (!photo || seenIds.has(photo.id)) return;
    const imageKey = photo.dataUrl || photo.url;
    if (imageKey && seenImages.has(imageKey)) return;
    seenIds.add(photo.id);
    if (imageKey) seenImages.add(imageKey);
    photos.push(photo);
  });
  return photos;
}

// When a photo expires. Legacy photos without a timestamp age from their
// entry date (start of that day) so they still auto-delete.
export function photoExpiresAt(photo, entryDateKey = null) {
  const base = photo?.createdAt ? new Date(photo.createdAt)
    : entryDateKey ? new Date(`${entryDateKey}T00:00:00`) : null;
  if (!base || Number.isNaN(base.getTime())) return null;
  return new Date(base.getTime() + PHOTO_RETENTION_DAYS * 24 * 60 * 60 * 1000);
}
export function isPhotoExpired(photo, now = new Date(), entryDateKey = null) {
  const expires = photoExpiresAt(photo, entryDateKey);
  return expires != null && now >= expires;
}

// Add one photo to a meal, enforcing the per-meal cap. Returns
// { ok, photo } or { ok: false, error } with a user-ready message.
export function addMealPhoto(meal, photo) {
  if (!Array.isArray(meal.photos)) meal.photos = migrateMealPhotos(meal);
  if (meal.photos.some((p) => p.id === photo.id))
    return { ok: false, error: "That photo is already attached to this meal." };
  if (meal.photos.length >= MAX_MEAL_PHOTOS)
    return { ok: false,
      error: `This meal already has ${MAX_MEAL_PHOTOS} photos (the maximum). ` +
        "Remove one before adding another — logged dishes stay either way." };
  meal.photos.push(photo);
  return { ok: true, photo };
}

// Remove one photo by id. Logged dishes are never touched.
export function removeMealPhoto(meal, photoId) {
  if (!Array.isArray(meal?.photos)) return false;
  const before = meal.photos.length;
  meal.photos = meal.photos.filter((p) => p.id !== photoId);
  return meal.photos.length !== before;
}

// Stored-payload size across every day/meal (dataUrl characters; host URLs
// are not counted against the reference build's local quota).
export function totalPhotoChars(entries) {
  let total = 0;
  for (const day of entries?.values?.() ?? [])
    for (const meal of Object.values(day?.meals ?? {}))
      for (const photo of meal?.photos ?? [])
        total += photo.dataUrl ? photo.dataUrl.length : 0;
  return total;
}

// Retention sweep over all entries: drop photos older than 7 days, and —
// when auto-clear-at-end-of-day is on — every photo from previous days.
// Logged dishes always remain. Returns how many photos were removed.
export function pruneMealPhotos(entries, { now = new Date(), todayKey = null,
                                           autoClearDaily = false } = {}) {
  let removed = 0;
  for (const [dateKey, day] of entries?.entries?.() ?? []) {
    for (const meal of Object.values(day?.meals ?? {})) {
      if (!Array.isArray(meal?.photos) || !meal.photos.length) continue;
      const before = meal.photos.length;
      meal.photos = meal.photos.filter((photo) =>
        !(autoClearDaily && todayKey && dateKey < todayKey)
        && !isPhotoExpired(photo, now, dateKey));
      removed += before - meal.photos.length;
    }
  }
  return removed;
}

// "Clear today's photos": remove every photo on one day, keep the dishes.
export function clearDayPhotos(day) {
  let removed = 0;
  for (const meal of Object.values(day?.meals ?? {})) {
    if (Array.isArray(meal?.photos)) { removed += meal.photos.length; meal.photos = []; }
  }
  return removed;
}

// Copy of entries with photos stripped, for JSON backup/export: photos
// never leave the user's own storage in an export (see SPEC.md).
export function entriesWithoutPhotos(entries) {
  const out = {};
  for (const [key, day] of entries?.entries?.() ?? []) {
    const meals = {};
    for (const [mealId, meal] of Object.entries(day?.meals ?? {}))
      meals[mealId] = { ...meal, photos: [] };
    out[key] = { ...day, meals };
  }
  return out;
}
