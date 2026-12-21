// Meal photo controller (generic reference build).
// Flow: snap/upload a photo -> host detection hook if present
// (window.__trackerDetectDish(file) -> [{name, servings}] | null, provided by
// a Muse copy) -> if detection is unavailable or fails, show the photo and
// ask "What's the dish?" -> user names/picks the dish (unknown dishes go
// through the add-your-own-dish form) -> dish is logged, the photo is
// annotated (dish labels + portions + nutrition caption ON the picture), and
// "Send picture to buddy" shares ONLY the annotated image: the share payload
// deliberately contains no text, title or caption beyond the picture itself.
// Photos here live in memory for the session only (object URLs); a Muse copy
// stores them in the user's sandbox with 7-day auto-delete (see SPEC.md).
//
// Air-fried veggies from a lunch photo (important): if "Air fried
// vegetables" is detected/picked in a LUNCH photo it auto-ticks the
// mandatory-before-lunch veggies item, but its calories count ONCE only.
// The dish is therefore NOT also logged as a lunch dish: the tick alone
// contributes one serving to lunch/day nutrition (mealNutrition dedupes
// even if the dish was also logged manually). Other meal photos add
// dishes to that meal only and tick nothing else.
export function createPhotoController(ctx) {
  const { changed, dishByName, esc, mealNutrition, round, sanitizeCustomDishes,
          saveSettings, searchDishes, showCustomDishForm, todayKey } = ctx;
  const annotatedByMeal = new Map(); // mealId -> { blob, url, lines }

  // Caption lines drawn onto the picture itself (never sent as message text).
  function annotationLines(meal, mealId, mealLabel) {
    const lines = [`${mealLabel} · ${todayKey()}`];
    for (const d of meal.dishes) {
      const info = dishByName(d.name);
      lines.push(`${d.name}${d.servings !== 1 ? ` ×${d.servings}` : ""}` +
        (info ? ` (${info.serving})` : ""));
    }
    for (const chip of meal.chips) lines.push(chip);
    // Veggies ticked (manually or auto-ticked from this photo) appear once
    // on the picture and once in its nutrition: mealNutrition adds the
    // serving only when the dish itself is not already logged.
    const veggiesTicked = mealId === "lunch" && ctx.state && ctx.day().airFriedVeggies;
    if (veggiesTicked && !meal.dishes.some((d) => /^air fried vegetables$/i.test(d.name)))
      lines.push("Air fried vegetables (before lunch)");
    const n = mealNutrition(meal, mealId, veggiesTicked);
    if (n.kcal > 0)
      lines.push(`~${Math.round(n.kcal)} kcal · protein ${round(n.protein, 1)}g · ` +
        `carbs ${round(n.carbs, 1)}g · fat ${round(n.fat, 1)}g · fibre ${round(n.fibre, 1)}g · GL ${round(n.gl, 1)} (rough estimate)`);
    return lines;
  }

  // The buddy share payload: the annotated picture and NOTHING else.
  // No text/title/url fields — the annotation on the image is the message.
  function buddyPhotoSharePayload(file) {
    return { files: [file] };
  }

  // Single entry point for logging dishes from a photo (detected or picked
  // in the "What's the dish?" flow). Lunch + "Air fried vegetables":
  // auto-tick day.airFriedVeggies and do NOT log the dish as well, so its
  // calories are counted exactly once (via the tick). If it was already
  // ticked manually, same result: still one serving in the totals.
  function applyPhotoDishes(def, meal, dishes, dayEntry) {
    let added = 0, airFriedVeggiesTicked = false;
    for (const d of dishes || []) {
      const info = d && dishByName(d.name);
      if (!info) continue;
      if (def.id === "lunch" && /^air fried vegetables$/i.test(info.name)) {
        if (dayEntry) dayEntry.airFriedVeggies = true;
        airFriedVeggiesTicked = true;
        continue;
      }
      const existing = meal.dishes.find((x) => x.name === info.name);
      if (existing) existing.servings = round(existing.servings + (d.servings || 1), 2);
      else meal.dishes.push({ name: info.name, servings: d.servings || 1 });
      added++;
    }
    return { added, airFriedVeggiesTicked };
  }

  const VEGGIES_NOTE = "Air-fried veggies ticked from your lunch photo — " +
    "counted once in calories.";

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

  async function annotatePhoto(file, lines) {
    const bitmap = await createImageBitmap(file);
    const maxW = 1080;
    const scale = Math.min(1, maxW / bitmap.width);
    const w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale);
    const lineH = 34, pad = 18;
    const captionH = pad * 2 + lines.length * lineH;
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h + captionH;
    const g = canvas.getContext("2d");
    g.drawImage(bitmap, 0, 0, w, h);
    g.fillStyle = "#14532d"; g.fillRect(0, h, w, captionH);
    g.fillStyle = "#ffffff"; g.font = "600 24px system-ui, sans-serif";
    lines.forEach((line, i) => g.fillText(line, pad, h + pad + (i + 1) * lineH - 10, w - pad * 2));
    const blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.9));
    return blob;
  }

  async function shareAnnotatedToBuddy(mealId) {
    const entry = annotatedByMeal.get(mealId);
    if (!entry) return;
    const file = new File([entry.blob], `meal-${mealId}.jpg`, { type: "image/jpeg" });
    const payload = buddyPhotoSharePayload(file);
    if (navigator.canShare && navigator.canShare(payload)) {
      // Image only — no accompanying text is added by the app.
      await navigator.share(payload);
    } else {
      // Fallback: download the annotated picture so the user can attach it
      // themselves. Still no prefilled message text anywhere.
      const a = document.createElement("a");
      a.href = entry.url; a.download = file.name; a.click();
      alert("Annotated picture downloaded — attach it in WhatsApp to send it to your buddy. No extra text is added.");
    }
  }

  // Renders the snap/upload section inside a meal card.
  function mealPhotoSection(def, meal, body) {
    const wrap = document.createElement("div"); wrap.className = "meal-photo";
    const btn = document.createElement("button"); btn.type = "button";
    btn.className = "btn small snap-meal-btn";
    btn.textContent = "📷 Snap / upload meal photo";
    btn.setAttribute("aria-label", `Snap or upload a photo of ${def.label}`);
    const input = document.createElement("input");
    input.type = "file"; input.accept = "image/*"; input.capture = "environment";
    input.hidden = true;
    const status = document.createElement("div"); status.className = "meal-photo-status";
    btn.onclick = () => input.click();
    input.onchange = async () => {
      const file = input.files?.[0];
      input.value = "";
      if (file) await handlePhoto(def, meal, file, status);
    };
    wrap.append(btn, input, status);
    const existing = annotatedByMeal.get(def.id);
    if (existing) renderAnnotated(def, existing, status);
    body.appendChild(wrap);
  }

  function renderAnnotated(def, entry, status) {
    status.innerHTML = "";
    const img = document.createElement("img");
    img.src = entry.url; img.alt = `Annotated photo of ${def.label}`;
    img.className = "meal-photo-img";
    const send = document.createElement("button"); send.type = "button";
    send.className = "btn small whatsapp";
    send.textContent = "Send picture to buddy";
    send.onclick = () => shareAnnotatedToBuddy(def.id);
    const note = document.createElement("p"); note.className = "muted small-text";
    note.textContent = "Sends only this annotated picture — no extra text. " +
      "The photo is not stored by this copy and is never part of the daily summary.";
    status.append(img, send, note);
  }

  async function finishWithDishes(def, meal, file, status) {
    const lines = annotationLines(meal, def.id, def.label);
    try {
      const blob = await annotatePhoto(file, lines);
      const old = annotatedByMeal.get(def.id);
      if (old) URL.revokeObjectURL(old.url);
      const entry = { blob, url: URL.createObjectURL(blob), lines };
      annotatedByMeal.set(def.id, entry);
      renderAnnotated(def, entry, status);
    } catch {
      status.innerHTML = '<p class="muted small-text">Dish logged. Could not annotate this photo in your browser.</p>';
    }
    changed();
  }

  function appendNote(status, text) {
    const note = document.createElement("p");
    note.className = "muted small-text"; note.textContent = text;
    status.appendChild(note);
  }

  async function handlePhoto(def, meal, file, status) {
    status.innerHTML = '<p class="muted small-text">Looking at your photo…</p>';
    // Host detection (Muse copy). Absent/failing detection is a normal path,
    // not an error: fall through to asking the user.
    let detected = null;
    if (typeof window !== "undefined" && typeof window.__trackerDetectDish === "function") {
      try { detected = await window.__trackerDetectDish(file, def.id); } catch { detected = null; }
    }
    const usable = Array.isArray(detected)
      ? detected.filter((d) => d && dishByName(d.name)) : [];
    if (usable.length) {
      const { added, airFriedVeggiesTicked } =
        applyPhotoDishes(def, meal, usable, ctx.day());
      if (added || airFriedVeggiesTicked) {
        await finishWithDishes(def, meal, file, status);
        if (airFriedVeggiesTicked) appendNote(status, VEGGIES_NOTE);
        return;
      }
    }
    askWhatsTheDish(def, meal, file, status);
  }

  // Detection-fail flow: show the photo, prompt "What's the dish?", let the
  // user pick a match or type a new dish, then annotate + log.
  function askWhatsTheDish(def, meal, file, status, noteText) {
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
    const pick = async (dishName, entered) => {
      const { airFriedVeggiesTicked } =
        applyPhotoDishes(def, meal, [{ name: dishName, servings: 1 }], ctx.day());
      learnDishCorrection(entered, dishName);
      try { await saveSettings(); } catch { /* correction kept for the session */ }
      URL.revokeObjectURL(img.src);
      await finishWithDishes(def, meal, file, status);
      if (airFriedVeggiesTicked) appendNote(status, VEGGIES_NOTE);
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
          const added = (ctx.state.settings.customDishes || [])[before];
          if (added) { URL.revokeObjectURL(img.src); await finishWithDishes(def, meal, file, status); }
        });
      };
      results.appendChild(addBtn);
    };
    status.append(img, prompt, search, results);
    if (noteText) appendNote(status, noteText);
    search.focus();
  }

  return { mealPhotoSection, annotationLines, buddyPhotoSharePayload, learnDishCorrection, applyPhotoDishes };
}
