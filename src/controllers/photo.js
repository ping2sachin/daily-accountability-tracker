// Meal photo controller (generic reference build).
// Multiple photos per meal: every meal slot (breakfast, midday snack,
// lunch, evening snack, dinner) holds meal.photos[] (src/models/photos.js,
// max 6), rendered as a thumbnail gallery with per-photo annotate, remove
// and "Send picture to buddy". Flow per photo: snap/upload (one or several
// files, processed in order) -> host detection hook if present
// (window.__trackerDetectDish(file, mealId) -> [{name, servings}] | null,
// provided by a Muse copy) -> if detection is unavailable or fails, show
// the photo and ask "What's the dish?" -> user names/picks the dish
// (unknown dishes go through the add-your-own-dish form) -> dish is logged
// once, the photo is compressed, annotated (dish labels + portions +
// nutrition caption ON the picture) and stored on the meal. Sharing sends
// ONLY that photo's annotated image: the share payload deliberately
// contains no text, title or caption beyond the picture itself, it happens
// per photo on explicit tap only, and photos never enter the daily summary.
// Stored photos auto-delete after 7 days (pruned on load and on render);
// the opt-in end-of-day auto-clear and "Clear today's photos" remove them
// sooner. Removing/expiring a photo never removes the logged dishes.
//
// Dedupe (important): the same canonical dish seen in several photos of
// the same meal is logged ONCE — a repeat detection/pick of a dish already
// in the meal is skipped, not added again. Only an explicit servings
// confirmation (applyPhotoDishes with explicitServings, e.g. the user
// edits the portion while confirming) changes the logged servings, and it
// sets the meal total for that dish rather than adding on top, so
// re-confirming the same portion never double-counts either.
//
// Air-fried veggies from a lunch photo (important): if "Air fried
// vegetables" is detected/picked in ANY lunch photo it auto-ticks the
// mandatory-before-lunch veggies item, but its calories count ONCE only.
// The dish is therefore NOT also logged as a lunch dish: the tick alone
// contributes one serving to lunch/day nutrition (mealNutrition dedupes
// even if the dish was also logged manually). Manual tick + photo, in
// either order and across any number of photos, still counts once.
// Other meal photos add dishes to that meal only and tick nothing else.
import { MAX_MEAL_PHOTOS, MAX_PHOTO_INPUT_BYTES, MAX_STORED_PHOTO_BYTES,
         MAX_TOTAL_PHOTO_CHARS, addMealPhoto, clearDayPhotos,
         isPhotoExpired, migrateMealPhotos, newPhotoId, photoExpiresAt,
         pruneMealPhotos, removeMealPhoto, totalPhotoChars }
  from "../models/photos.js";

export function createPhotoController(ctx) {
  const { changed, dishByName, esc, mealNutrition, round,
          saveSettings, searchDishes, showCustomDishForm, todayKey } = ctx;
  // Transient per-meal notice (veggies/dedupe/error), keyed by day+meal so
  // it survives the re-render that changed() triggers after adding a photo.
  const noticeByMeal = new Map();
  const noticeKey = (mealId) =>
    `${ctx.state?.selectedDate || todayKey()}:${mealId}`;
  const setNotice = (mealId, text) => noticeByMeal.set(noticeKey(mealId), text);
  const VEGGIES_RE = /^air fried vegetables$/i;

  // Caption lines drawn onto the picture itself (never sent as message
  // text). With photoDishes, the annotation describes THIS photo only
  // (its dishes + their nutrition); without, it describes the whole meal
  // (legacy callers/tests).
  function annotationLines(meal, mealId, mealLabel, photoDishes = null, opts = {}) {
    const dateKey = opts.dateKey || ctx.state?.selectedDate || todayKey();
    const lines = [`${mealLabel} · ${dateKey}`];
    let nutritionMeal = meal, includeVeggies = false;
    if (Array.isArray(photoDishes)) {
      const seen = new Set(), dishes = [];
      for (const d of photoDishes) {
        const info = d && dishByName(d.name);
        if (!info || seen.has(info.name)) continue;
        seen.add(info.name);
        if (mealId === "lunch" && VEGGIES_RE.test(info.name)) {
          includeVeggies = true;
          lines.push("Air fried vegetables (before lunch)");
          continue;
        }
        dishes.push({ name: info.name, servings: d.servings || 1 });
        lines.push(`${info.name}${(d.servings || 1) !== 1 ? ` ×${d.servings}` : ""}` +
          ` (${info.serving})`);
      }
      nutritionMeal = { chips: [], dishes, rotis: 0, katoris: 0 };
    } else {
      for (const d of meal.dishes) {
        const info = dishByName(d.name);
        lines.push(`${d.name}${d.servings !== 1 ? ` ×${d.servings}` : ""}` +
          (info ? ` (${info.serving})` : ""));
      }
      for (const chip of meal.chips) lines.push(chip);
      // Veggies ticked (manually or auto-ticked from a photo) appear once
      // on the picture and once in its nutrition: mealNutrition adds the
      // serving only when the dish itself is not already logged.
      includeVeggies = mealId === "lunch" && !!(ctx.state && ctx.day().airFriedVeggies);
      if (includeVeggies && !meal.dishes.some((d) => VEGGIES_RE.test(d.name)))
        lines.push("Air fried vegetables (before lunch)");
    }
    if (opts.duplicates?.length)
      lines.push("Already logged for this meal — counted once");
    const n = mealNutrition(nutritionMeal, mealId, includeVeggies);
    if (n.kcal > 0)
      lines.push(`~${Math.round(n.kcal)} kcal · protein ${round(n.protein, 1)}g · carbs ${round(n.carbs, 1)}g`);
      lines.push(`fat ${round(n.fat, 1)}g · fibre ${round(n.fibre, 1)}g · GL ${round(n.gl, 1)} (rough estimate)`);
    return lines;
  }

  // The buddy share payload: the annotated picture and NOTHING else.
  // No text/title/url fields — the annotation on the image is the message.
  function buddyPhotoSharePayload(file) {
    return { files: [file] };
  }

  // Single entry point for logging dishes from a photo (detected or picked
  // in the "What's the dish?" flow). See the dedupe/veggies rules above.
  // opts.explicitServings (or per-dish explicitServings) means the user
  // confirmed the portion: servings is then the meal TOTAL for that dish.
  function applyPhotoDishes(def, meal, dishes, dayEntry, opts = {}) {
    let added = 0, airFriedVeggiesTicked = false;
    const skippedDuplicates = [], updatedServings = [], seenInPhoto = new Set();
    for (const d of dishes || []) {
      const info = d && dishByName(d.name);
      if (!info) continue;
      if (def.id === "lunch" && VEGGIES_RE.test(info.name)) {
        if (dayEntry) dayEntry.airFriedVeggies = true;
        airFriedVeggiesTicked = true;
        continue;
      }
      const servings = Math.max(0.5, Math.min(10, +(d.servings || 1) || 1));
      const explicit = opts.explicitServings === true || d.explicitServings === true;
      const existing = meal.dishes.find((x) => x.name === info.name);
      if (seenInPhoto.has(info.name) && !explicit) {
        if (!skippedDuplicates.includes(info.name)) skippedDuplicates.push(info.name);
        continue;
      }
      seenInPhoto.add(info.name);
      if (existing && !explicit) {
        // Same dish already logged for this meal (manual entry or an
        // earlier photo): counted once, never added again.
        if (!skippedDuplicates.includes(info.name)) skippedDuplicates.push(info.name);
        continue;
      }
      if (existing) {
        if (existing.servings !== servings) {
          existing.servings = round(servings, 2);
          updatedServings.push(info.name);
        } else if (!skippedDuplicates.includes(info.name)) {
          skippedDuplicates.push(info.name);
        }
        continue;
      }
      meal.dishes.push({ name: info.name, servings });
      added++;
    }
    return { added, airFriedVeggiesTicked, skippedDuplicates, updatedServings };
  }

  const VEGGIES_NOTE = "Air-fried veggies ticked from your lunch photo — " +
    "counted once in calories.";
  const duplicateNote = (names) =>
    `${names.join(", ")} already logged for this meal — counted once, not added again.`;

  // Dish-correction learning hook: remember what the user corrected/entered
  // (locally, in their own settings; never shared, never sent to the buddy),
  // and notify a host (Muse) that can research/learn the dish properly.
  function learnDishCorrection(entered, matched) {
    const correction = { entered: String(entered).slice(0, 80),
                         matched: String(matched).slice(0, 80), date: todayKey() };
    const list = ctx.state.settings.dishCorrections || [];
    ctx.state.settings.dishCorrections = [...list.slice(-99), correction];
    if (typeof window !== "undefined" && typeof window.__trackerDishCorrection === "function") {
      try { window.__trackerDishCorrection(correction); } catch { /* host hook is best-effort */ }
    }
    return correction;
  }

  // --- Image compression -------------------------------------------------
  // Reject non-images and absurdly large inputs before any work, with a
  // clear message. Returns an error string, or null when the file is fine.
  function validatePhotoFile(file) {
    if (!file) return "No photo selected.";
    if (file.type && !/^image\//.test(file.type))
      return `"${file.name || "That file"}" is not an image — pick a meal photo.`;
    if (file.size > MAX_PHOTO_INPUT_BYTES)
      return `That photo is too large (${(file.size / 1048576).toFixed(1)} MB; ` +
        `max ${MAX_PHOTO_INPUT_BYTES / 1048576} MB). Pick a smaller copy.`;
    return null;
  }

  async function decodeImage(source) {
    try { return await createImageBitmap(source, { imageOrientation: "from-image" }); }
    catch { return createImageBitmap(source); }
  }

  // Resize + re-encode as JPEG, stepping down until the stored size fits
  // the per-photo budget. Throws a user-ready error when even the smallest
  // step is too large, so callers never store an oversized image silently.
  async function encodeJpeg(bitmap, draw, maxBytes = MAX_STORED_PHOTO_BYTES) {
    const steps = [[1080, 0.85], [960, 0.8], [840, 0.72], [720, 0.65], [600, 0.55]];
    let last = null;
    for (const [maxW, quality] of steps) {
      const scale = Math.min(1, maxW / bitmap.width);
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      const extraH = draw(canvas, w, h);
      canvas.width = w; canvas.height = h + extraH;
      draw(canvas, w, h, true);
      last = await new Promise((res) => canvas.toBlob(res, "image/jpeg", quality));
      if (last && last.size <= maxBytes) return last;
    }
    if (!last) throw new Error("Could not process that photo in your browser.");
    throw new Error("That photo is still too large after compression " +
      `(${(last.size / 1024).toFixed(0)} KB; max ${(maxBytes / 1024).toFixed(0)} KB). ` +
      "It was not stored — try a smaller or less detailed photo.");
  }

  // Plain compressed copy, used to preflight a photo (decodable + fits the
  // storage budget) before any dish is logged from it.
  async function compressPhoto(file) {
    const bitmap = await decodeImage(file);
    try {
      return await encodeJpeg(bitmap, (canvas, w, h, paint) => {
        if (paint) canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
        return 0;
      });
    } finally { bitmap.close?.(); }
  }

  async function annotatePhoto(source, lines) {
    const bitmap = await decodeImage(source);
    try {
      return await encodeJpeg(bitmap, (canvas, w, h, paint) => {
        const lineH = 34, pad = 18;
        const captionH = pad * 2 + lines.length * lineH;
        if (paint) {
          const g = canvas.getContext("2d");
          g.drawImage(bitmap, 0, 0, w, h);
          g.fillStyle = "#14532d"; g.fillRect(0, h, w, captionH);
          g.fillStyle = "#ffffff"; g.font = `600 ${Math.max(16, Math.round(24 * w / 1080))}px system-ui, sans-serif`;
          lines.forEach((line, i) =>
            g.fillText(line, pad, h + pad + (i + 1) * lineH - 10, w - pad * 2));
        }
        return captionH;
      });
    } finally { bitmap.close?.(); }
  }

  const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read the annotated photo."));
    reader.readAsDataURL(blob);
  });

  async function photoBlob(photo) {
    if (photo.dataUrl) return (await fetch(photo.dataUrl)).blob();
    if (photo.url) return (await fetch(photo.url)).blob();
    throw new Error("This photo has no stored image to share.");
  }

  // Per-photo buddy share: only this photo's annotated image, only on tap.
  async function sharePhotoToBuddy(def, photo) {
    try {
      const blob = await photoBlob(photo);
      const file = new File([blob], `meal-${def.id}-${photo.id}.jpg`,
        { type: blob.type || "image/jpeg" });
      const payload = buddyPhotoSharePayload(file);
      if (navigator.canShare && navigator.canShare(payload)) {
        // Image only — no accompanying text is added by the app.
        await navigator.share(payload);
      } else {
        // Fallback: download the annotated picture so the user can attach
        // it themselves. Still no prefilled message text anywhere.
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        alert("Annotated picture downloaded — attach it in WhatsApp to send it to your buddy. No extra text is added.");
      }
    } catch (e) {
      if (e?.name !== "AbortError") // user closed the share sheet: not an error
        alert(`Could not share that picture: ${e.message}`);
    }
  }

  // Retention: 7-day auto-delete always; previous days too when the
  // end-of-day auto-clear setting is on. Returns photos removed.
  function pruneExpiredPhotos() {
    if (!ctx.state?.entries) return 0;
    return pruneMealPhotos(ctx.state.entries, {
      now: new Date(), todayKey: todayKey(),
      autoClearDaily: ctx.state.settings?.autoClearMealPhotosDaily === true,
    });
  }

  // "Clear today's photos" (Settings): all of today's meal photos, dishes kept.
  function clearTodaysPhotos() {
    const removed = clearDayPhotos(ctx.day());
    for (const key of [...noticeByMeal.keys()])
      if (key.startsWith(`${ctx.state?.selectedDate || todayKey()}:`))
        noticeByMeal.delete(key);
    return removed;
  }

  // Renders the snap/upload section + thumbnail gallery inside a meal card.
  function mealPhotoSection(def, meal, body) {
    if (!Array.isArray(meal.photos)) meal.photos = migrateMealPhotos(meal);
    // Drop this meal's expired photos on render (load-time sweep covers
    // the rest); persist quietly without a re-render loop.
    const entryDate = ctx.state?.selectedDate || todayKey();
    const autoClear = ctx.state?.settings?.autoClearMealPhotosDaily === true;
    const before = meal.photos.length;
    meal.photos = meal.photos.filter((p) =>
      !(autoClear && entryDate < todayKey()) && !isPhotoExpired(p, new Date(), entryDate));
    if (meal.photos.length !== before && typeof ctx.persist === "function")
      ctx.persist().catch(() => { /* next save retries */ });

    const wrap = document.createElement("div"); wrap.className = "meal-photo";
    const btn = document.createElement("button"); btn.type = "button";
    btn.className = "btn small snap-meal-btn";
    const full = meal.photos.length >= MAX_MEAL_PHOTOS;
    btn.textContent = meal.photos.length
      ? `📷 Add another photo (${meal.photos.length}/${MAX_MEAL_PHOTOS})`
      : "📷 Snap / upload meal photo";
    btn.disabled = full;
    btn.setAttribute("aria-label", `Snap or upload a photo of ${def.label}`);
    const input = document.createElement("input");
    // No capture attribute: the phone chooser then offers camera AND photo
    // library, and library picks can select several photos at once.
    input.type = "file"; input.accept = "image/*";
    input.multiple = true; input.hidden = true;
    const status = document.createElement("div"); status.className = "meal-photo-status";
    status.dataset.mealPhotoStatus = def.id;
    btn.onclick = () => input.click();
    input.onchange = async () => {
      const files = [...(input.files || [])];
      input.value = "";
      // Sequential: each photo gets its own detection / "What's the dish?"
      // step, and the cap/dedupe rules apply photo by photo. changed()
      // re-renders between photos, so re-query the live status node (and
      // stop if the user switched day mid-queue).
      const startDate = ctx.state?.selectedDate;
      for (const file of files) {
        if (ctx.state?.selectedDate !== startDate) break;
        const live = document.querySelector(
          `[data-meal-photo-status="${def.id}"]`) || status;
        await handlePhoto(def, meal, file, live);
      }
    };
    wrap.append(btn, input);
    if (full) {
      const note = document.createElement("p"); note.className = "muted small-text";
      note.textContent = `Maximum ${MAX_MEAL_PHOTOS} photos per meal — remove one to add another.`;
      wrap.appendChild(note);
    }
    const notice = noticeByMeal.get(noticeKey(def.id));
    if (notice) {
      const note = document.createElement("p"); note.className = "muted small-text";
      note.textContent = notice; wrap.appendChild(note);
    }
    if (meal.photos.length) wrap.appendChild(renderGallery(def, meal));
    wrap.appendChild(status);
    body.appendChild(wrap);
  }

  function renderGallery(def, meal) {
    const gallery = document.createElement("div"); gallery.className = "meal-photo-gallery";
    meal.photos.forEach((photo, i) => {
      const fig = document.createElement("figure"); fig.className = "meal-photo-item";
      if (photo.dataUrl || photo.url) {
        const img = document.createElement("img");
        img.src = photo.dataUrl || photo.url;
        img.alt = `Annotated photo ${i + 1} of ${def.label}` +
          (photo.dishes?.length ? `: ${photo.dishes.map((d) => d.name).join(", ")}` : "");
        img.className = "meal-photo-img";
        fig.appendChild(img);
      } else {
        const placeholder = document.createElement("p");
        placeholder.className = "muted small-text";
        placeholder.textContent = "Photo image not stored in this copy.";
        fig.appendChild(placeholder);
      }
      const cap = document.createElement("figcaption");
      cap.className = "muted small-text";
      const expires = photoExpiresAt(photo, ctx.state?.selectedDate || todayKey());
      cap.textContent = [
        photo.dishes?.map((d) => d.name).join(", "),
        expires ? `auto-deletes ${expires.toLocaleDateString()}` : "",
      ].filter(Boolean).join(" · ");
      fig.appendChild(cap);
      const row = document.createElement("div"); row.className = "meal-photo-actions";
      const send = document.createElement("button"); send.type = "button";
      send.className = "btn small whatsapp";
      send.textContent = "Send picture to buddy";
      send.setAttribute("aria-label", `Send ${def.label} photo ${i + 1} to your buddy`);
      send.onclick = () => sharePhotoToBuddy(def, photo);
      const remove = document.createElement("button"); remove.type = "button";
      remove.className = "btn small ghost";
      remove.textContent = "Remove photo";
      remove.setAttribute("aria-label", `Remove ${def.label} photo ${i + 1}`);
      remove.onclick = () => {
        removeMealPhoto(meal, photo.id);
        setNotice(def.id, "Photo removed — logged dishes stay.");
        changed();
      };
      row.append(send, remove);
      fig.appendChild(row);
      gallery.appendChild(fig);
    });
    const note = document.createElement("p"); note.className = "muted small-text";
    note.textContent = "Each Send shares only that annotated picture — no extra text. " +
      "Photos auto-delete after 7 days and are never part of the daily summary; logged dishes stay.";
    gallery.appendChild(note);
    return gallery;
  }

  // Annotate + store one photo after its dishes were logged. Storage
  // failures (cap, total quota, persist error) remove the photo again and
  // say so clearly; the logged dishes remain either way.
  async function finishWithDishes(def, meal, compressed, photoDishes, result) {
    const notes = [];
    if (result?.airFriedVeggiesTicked) notes.push(VEGGIES_NOTE);
    if (result?.skippedDuplicates?.length)
      notes.push(duplicateNote(result.skippedDuplicates));
    try {
      const lines = annotationLines(meal, def.id, def.label, photoDishes,
        { duplicates: result?.skippedDuplicates });
      const blob = await annotatePhoto(compressed, lines);
      const dataUrl = await blobToDataUrl(blob);
      if (ctx.state?.entries
          && totalPhotoChars(ctx.state.entries) + dataUrl.length > MAX_TOTAL_PHOTO_CHARS)
        throw new Error("Photo storage is full — this photo was not stored. " +
          "Remove some meal photos (or clear today's photos in Settings) and try again. Logged dishes stay.");
      const photo = { id: newPhotoId(), createdAt: new Date().toISOString(),
        dataUrl, url: null,
        dishes: (photoDishes || []).map((d) => ({
          name: dishByName(d.name)?.name || d.name, servings: d.servings || 1 })),
        lines };
      const addedPhoto = addMealPhoto(meal, photo);
      if (!addedPhoto.ok) throw new Error(addedPhoto.error);
      if (typeof ctx.persist === "function") {
        try { await ctx.persist(); }
        catch (e) {
          removeMealPhoto(meal, photo.id);
          throw new Error(`Storage full — photo not stored (${e.message}). ` +
            "Remove some meal photos and try again. Logged dishes stay.");
        }
      }
    } catch (e) {
      notes.push(`Dish logged. ${e.message}`);
    }
    if (notes.length) setNotice(def.id, notes.join(" "));
    else noticeByMeal.delete(noticeKey(def.id));
    changed();
  }

  async function handlePhoto(def, meal, file, status) {
    if (!Array.isArray(meal.photos)) meal.photos = migrateMealPhotos(meal);
    if (meal.photos.length >= MAX_MEAL_PHOTOS) {
      setNotice(def.id, `This meal already has ${MAX_MEAL_PHOTOS} photos (the maximum). ` +
        "Remove one before adding another — logged dishes stay either way.");
      changed(); return;
    }
    const invalid = validatePhotoFile(file);
    if (invalid) { setNotice(def.id, invalid); changed(); return; }
    status.innerHTML = '<p class="muted small-text">Looking at your photo…</p>';
    // Preflight compression before logging anything: an undecodable or
    // oversized photo fails here, not after its dishes hit the totals.
    let compressed;
    try { compressed = await compressPhoto(file); }
    catch (e) { setNotice(def.id, e.message); changed(); return; }
    // Host detection (Muse copy). Absent/failing detection is a normal
    // path, not an error: fall through to asking the user.
    let detected = null;
    if (typeof window !== "undefined" && typeof window.__trackerDetectDish === "function") {
      try { detected = await window.__trackerDetectDish(file, def.id); } catch { detected = null; }
    }
    const usable = Array.isArray(detected)
      ? detected.filter((d) => d && dishByName(d.name)) : [];
    if (usable.length) {
      const result = applyPhotoDishes(def, meal, usable, ctx.day());
      if (result.added || result.airFriedVeggiesTicked
          || result.skippedDuplicates.length || result.updatedServings.length) {
        await finishWithDishes(def, meal, compressed, usable, result);
        return;
      }
    }
    await askWhatsTheDish(def, meal, file, compressed, status);
  }

  // Detection-fail flow: show the photo, prompt "What's the dish?", let the
  // user pick a match or type a new dish, then annotate + log. Resolves
  // when this photo is done or skipped, so multi-file picks queue cleanly.
  function askWhatsTheDish(def, meal, file, compressed, status) {
    return new Promise((resolve) => {
      status.innerHTML = "";
      const img = document.createElement("img");
      img.src = URL.createObjectURL(file);
      img.alt = `Your ${def.label} photo`;
      img.className = "meal-photo-img";
      const prompt = document.createElement("p");
      prompt.innerHTML = "<strong>What's the dish?</strong> " +
        '<span class="muted small-text">Couldn\'t identify it automatically — type it and it will be logged and labelled on the picture.</span>';
      const search = document.createElement("input");
      search.type = "search"; search.className = "dish-search";
      search.placeholder = "What's the dish? e.g. masala dosa";
      search.setAttribute("aria-label", "What's the dish in this photo?");
      const results = document.createElement("div");
      const skip = document.createElement("button"); skip.type = "button";
      skip.className = "btn small ghost"; skip.textContent = "Skip this photo";
      skip.onclick = () => { URL.revokeObjectURL(img.src); changed(); resolve(); };
      const pick = async (dishName, entered) => {
        const dishes = [{ name: dishName, servings: 1 }];
        const result = applyPhotoDishes(def, meal, dishes, ctx.day());
        learnDishCorrection(entered, dishName);
        try { await saveSettings(); } catch { /* correction kept for the session */ }
        URL.revokeObjectURL(img.src);
        await finishWithDishes(def, meal, compressed, dishes, result);
        resolve();
      };
      search.oninput = () => {
        const q = search.value.trim(); results.innerHTML = "";
        if (q.length < 2) return;
        results.className = "search-results";
        for (const match of searchDishes(q)) {
          const b = document.createElement("button"); b.type = "button";
          b.innerHTML = `<span><strong>${esc(match.name)}</strong> <span class="muted">${esc(match.serving)}</span></span>` +
            `<span class="muted">~${match.kcal} kcal</span>`;
          b.onclick = () => pick(match.name, q);
          results.appendChild(b);
        }
        const addBtn = document.createElement("button"); addBtn.type = "button";
        addBtn.className = "add-custom-dish";
        addBtn.textContent = `＋ New dish: "${q}" — add it and label the photo`;
        addBtn.onclick = () => {
          // Unknown dish: manual values here; a Muse host learns it via the
          // correction hook. Either way it joins the personal dish database.
          learnDishCorrection(q, q);
          const before = (ctx.state.settings.customDishes || []).length;
          showCustomDishForm(results, q, meal, async () => {
            const addedDish = (ctx.state.settings.customDishes || [])[before];
            if (addedDish) {
              URL.revokeObjectURL(img.src);
              await finishWithDishes(def, meal, compressed,
                [{ name: addedDish.name, servings: 1 }], {});
            }
            resolve();
          });
        };
        results.appendChild(addBtn);
      };
      status.append(img, prompt, search, results, skip);
      search.focus();
    });
  }

  return { mealPhotoSection, annotationLines, buddyPhotoSharePayload,
           learnDishCorrection, applyPhotoDishes, validatePhotoFile,
           sharePhotoToBuddy, pruneExpiredPhotos, clearTodaysPhotos };
}
