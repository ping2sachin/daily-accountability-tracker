// Today view + checklist rendering (meal cards incl. photo snap, supplements checklist, lab-report nudge).
import { MEALS } from "../models/constants.js";
import { allSupplements, groupedSupplementSchedule } from "../models/supplements.js";
import { nextTestDue } from "../models/bloodwork.js";
export function createTodayView(ctx) {
  const { $, addDays, buildSummary, changed, clamp01, completion, day, dishByName, esc, fmtLen, glRating, goals, lunchHasMain, lunchScore, mealHasFood, mealNutrition, mealPhotoSection, measurementDue, persist, prettyDate, renderDashboard, round, runCard, sanitizeCustomDishes, saveManualWeight, saveSettings, searchDishes, shortDate, streakAndWeek, syncMeasurementCheckbox, syncRunCheckbox, todayKey, waistHipRatio, weightSourceLabel } = ctx;
  function renderAll() {
    $("datePicker").value = ctx.state.selectedDate;
    $("datePicker").max = todayKey();
    const isPast = ctx.state.selectedDate < todayKey();
    $("pastDayTag").classList.toggle("hidden", !isPast);
    $("todayBtn").classList.toggle("hidden", !isPast);
    renderWeekStrip(); renderProgress(); renderChecklist(); renderDashboard();
    const preview = $("summaryPreview");
    if (preview) preview.textContent = buildSummary();
    syncMeasurementCheckbox(); syncRunCheckbox();
  }
  function renderWeekStrip() {
    const strip = $("weekStrip"); strip.innerHTML = "";
    for (let i = 6; i >= 0; i--) {
      const key = addDays(todayKey(), -i);
      const d = ctx.state.entries.get(key);
      const pct = d ? completion(d).pct : null;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "week-day" + (key === ctx.state.selectedDate ? " selected" : "") +
        (pct == null ? "" : pct >= 80 ? " good" : pct >= 40 ? " mid" : " low");
      const label = new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { weekday: "narrow" });
      btn.innerHTML = `${esc(label)} ${key.slice(8)}<span class="pct">${pct == null ? "–" : pct + "%"}</span>`;
      btn.onclick = () => { ctx.state.selectedDate = key; renderAll(); };
      strip.appendChild(btn);
    }
  }
  function renderProgress() {
    const { pct, done, total } = completion(day());
    $("dayTitle").textContent = ctx.state.selectedDate === todayKey() ? "Today" : prettyDate(ctx.state.selectedDate);
    $("progressText").textContent =
      `${done} of ${total} goals done${ctx.state.selectedDate === todayKey() ? "" : ` · ${prettyDate(ctx.state.selectedDate)}`}`;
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
    const keys = [...ctx.state.entries.keys()].sort().reverse();
    for (const pass of [mealId, null]) {
      for (const key of keys) {
        const d = ctx.state.entries.get(key);
        const meals = pass ? [d.meals[pass]] : MEALS.map((m) => d.meals[m.id]);
        for (const meal of meals) for (const dish of meal.dishes)
          if (!inMeal.has(dish.name) && !seen.includes(dish.name)) seen.push(dish.name);
        if (seen.length >= 6) return seen.slice(0, 6);
      }
    }
    return seen.slice(0, 6);
  }

  function showCustomDishForm(container, presetName, meal, onSaved = null) {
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
    const vitD = field("Vitamin D (IU, optional)", "", "number", "10");
    const magnesium = field("Magnesium (mg, optional)", "", "number", "5");
    const zinc = field("Zinc (mg, optional)", "", "number", "0.5");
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
        micros: { ...(vitD.value ? { vitD: +vitD.value } : {}),
                  ...(magnesium.value ? { magnesium: +magnesium.value } : {}),
                  ...(zinc.value ? { zinc: +zinc.value } : {}) },
      }])[0];
      ctx.state.settings.customDishes = [...(ctx.state.settings.customDishes || []), dish];
      meal.dishes.push({ name: dish.name, servings: 1 });
      try { await saveSettings(); } catch (e) { msg.textContent = `Saved locally, sync failed: ${e.message}`; }
      changed();
      if (onSaved) onSaved(dish);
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
      // 0) Snap/upload a meal photo: annotate the picture itself; sharing
      // sends only that annotated image, with no extra text (photo.js).
      mealPhotoSection(def, meal, body);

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
    root.appendChild(meal("middaySnack"));

    // ---- Meals: lunch, evening snack & dinner in chronological order.
    // Snacks stay visible (labelled optional), never in a collapsed row.
    root.appendChild(sectionTitle("🍽️ Meals", "lunch, snack & dinner"));
    root.appendChild(itemCard("Air fried veggies (before lunch)", false,
      d.airFriedVeggies ? 1 : 0, toggle("airFriedVeggies"),
      (body) => {
        if (!d.airFriedVeggies)
          body.appendChild(noteEl("Mandatory before lunch — half of the lunch goal"));
      }, "mandatory before lunch"));
    root.appendChild(meal("lunch"));
    root.appendChild(meal("eveningSnack"));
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
        input.onchange = () => { d.steps = Math.max(0, +input.value || 0); d.stepsSource = d.steps > 0 ? "manual" : null; changed(); };
        body.appendChild(input);
        const quick = document.createElement("div"); quick.className = "chips";
        for (const add of [500, 1000, 2000]) {
          const b = document.createElement("button"); b.type = "button"; b.className = "chip";
          b.textContent = `+${add.toLocaleString()}`;
          b.onclick = () => { d.steps += add; d.stepsSource = "manual"; changed(); };
          quick.appendChild(b);
        }
        body.appendChild(quick);
        body.appendChild(noteEl(d.stepsSource === "health"
          ? "Steps from Apple Health sync. Type your own count to override — manual steps are never overwritten by a sync."
          : "Cycling never counts as steps, and run/walk activities don't add to this total (no double-counting)."));
        if (d.steps > 0 && d.steps < g.stepsGoal)
          body.appendChild(noteEl(`⚠️ ${d.steps.toLocaleString()} steps — ${(g.stepsGoal - d.steps).toLocaleString()} to go`));
        else if (d.steps >= g.stepsGoal) {
          const note = noteEl(`🎉 Goal reached: ${d.steps.toLocaleString()} steps`);
          note.classList.add("good"); body.appendChild(note);
        }
      }, `goal ${g.stepsGoal.toLocaleString()} steps`));
    root.appendChild(runCard());
    root.appendChild(optionalGroup("Workout & work-hour breaks (optional)", [
      itemCard("Workout", true, d.workout.types.length ? 1 : 0, () => {}, (body) => {
        const chips = document.createElement("div"); chips.className = "chips";
        for (const [id, label] of [["running", "🏃 Running"], ["walking", "🚶 Walking"],
                                   ["cycling", "🚴 Cycling"], ["functional", "Functional training"],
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
    const nudge = bloodWorkNudge(); if (nudge) root.appendChild(nudge);
    root.appendChild(optionalGroup("Supplements, mints, body & mood (optional)", [
      supplementsCard(d),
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

  function supplementsCard(d) {
    const logged = d.supplementLog || [];
    return itemCard("Supplements", true, logged.length ? 1 : d.supplements ? 1 : 0, () => {}, (body) => {
      body.appendChild(noteEl("Tick what you took today, by time of day — per-dose strengths count into Analyse macro/micro totals (labelled food vs supplement). Example schedule with typical label strengths; edit strengths, times and entries in Settings to match yours. Nothing is auto-ticked. Not medical advice."));
      const scheduledIds = new Set();
      const rowFor = (def, slot) => {
        const entry = slot
          ? logged.find((e) => e.slotId === slot.entryId)
          : logged.find((e) => e.id === def.id && !e.slotId);
        const row = document.createElement("div"); row.className = "supplement-row";
        const label = document.createElement("label"); label.className = "supplement-check";
        const box = document.createElement("input"); box.type = "checkbox"; box.checked = !!entry;
        box.onchange = () => {
          const rest = slot
            ? logged.filter((e) => e.slotId !== slot.entryId)
            : logged.filter((e) => !(e.id === def.id && !e.slotId));
          d.supplementLog = box.checked
            ? [...rest, { id: def.id, name: def.name, qty: 1,
                           ...(slot ? { slotId: slot.entryId, timeOfDay: slot.timeOfDay } : {}) }]
            : rest;
          d.supplements = d.supplementLog.length > 0;
          changed();
        };
        label.append(box, document.createTextNode(
          ` ${def.name} — ${def.strength} ${def.unit} (${def.serving})${slot?.note ? ` · ${slot.note}` : ""}`));
        row.appendChild(label);
        if (entry) row.appendChild(counterEl(entry.qty, 0.5, (v) => {
          if (v < 0.5) d.supplementLog = logged.filter((e) => e !== entry);
          else entry.qty = v;
          d.supplements = d.supplementLog.length > 0;
          changed();
        }, (v) => `${v}×`, true));
        return row;
      };
      for (const group of groupedSupplementSchedule(ctx.state.settings)) {
        const head = document.createElement("h4"); head.className = "supplement-time-heading";
        head.textContent = `${group.label} · ${group.hint}`;
        body.appendChild(head);
        for (const slot of group.entries) {
          scheduledIds.add(slot.supplementId);
          body.appendChild(rowFor(slot.def, slot));
        }
      }
      // Anything not on the schedule (incl. legacy ticks) stays available.
      const others = allSupplements(ctx.state.settings).filter((def) => !scheduledIds.has(def.id));
      if (others.length) {
        const head = document.createElement("h4"); head.className = "supplement-time-heading";
        head.textContent = "Other supplements";
        body.appendChild(head);
        for (const def of others) body.appendChild(rowFor(def, null));
      }
    }, "daily checklist by time of day, optional");
  }

  // Blood-work nudge: private, never in the buddy summary. Shown when no
  // report is recorded or the next test is due/overdue (unless snoozed).
  function bloodWorkNudge() {
    const bw = ctx.state.bloodWork;
    if (!bw || (bw.snoozedUntil && bw.snoozedUntil > todayKey())) return null;
    const due = nextTestDue(bw, todayKey());
    if (due.status === "ok") return null;
    const card = document.createElement("div"); card.className = "card blood-nudge";
    const text = due.status === "none"
      ? "🧪 Have you had recent blood work? Add your latest report (vitamin D, B12, ferritin, HbA1c, lipids…) in the Lab tab to track markers and get a next-test reminder. Private — never sent to your buddy."
      : `🧪 Lab test ${due.status === "overdue" ? "overdue" : "due soon"} — last report ${due.lastDate}, next due around ${due.dueDate}. Private — never sent to your buddy.`;
    card.innerHTML = `<p>${esc(text)}</p>`;
    const row = document.createElement("div"); row.className = "btn-row";
    const open = document.createElement("button"); open.type = "button";
    open.className = "btn primary small"; open.textContent = "Open Lab reports";
    open.onclick = () => document.querySelector('[data-tab="lab"]')?.click();
    const snooze = document.createElement("button"); snooze.type = "button";
    snooze.className = "btn small ghost"; snooze.textContent = "Remind me in 30 days";
    snooze.onclick = async () => {
      bw.snoozedUntil = addDays(todayKey(), 30);
      try { await persist(); } catch { /* snooze applies this session */ }
      renderAll();
    };
    row.append(open, snooze); card.appendChild(row);
    return card;
  }

  function bodyCard(d) {
    const card = document.createElement("div"); card.className = "card";
    const { due, latest } = measurementDue();
    const whr = waistHipRatio(latest);
    card.innerHTML = `<h3>Body measurements (weekly)</h3>
      ${due ? `<p class="sunday-prompt">📏 Sunday check-in: time for this week's weight and tape measurements.
        Use a soft tape: snug on the skin, not tight.</p>` : ""}
      <p class="muted">${latest
        ? `Latest ${esc(shortDate(latest.date))}: weight ${latest.weightKg ?? "–"} kg${latest.weightKg != null ? ` (${weightSourceLabel(latest)})` : ""} · waist ${fmtLen(latest.waistCm)} · hips ${fmtLen(latest.hipsCm)}${whr ? ` · waist-hip ${whr}` : ""}`
        : "No measurements yet. Weigh in and tape neck, upper arm, chest, waist, hips and thigh — Sunday mornings work best."}</p>`;
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "btn primary";
    btn.textContent = latest ? "View / update measurements" : "Add measurements";
    btn.onclick = () => {
      ctx.state.analysisTab = "body";
      document.querySelector('[data-tab="dashboard"]')?.click();
      renderDashboard();
    };
    card.appendChild(btn);
    // Manual weight entry right on Today (Apple Health sync in Muse is the
    // alternative; a manual weight is never overwritten by a sync).
    const weightRow = document.createElement("div"); weightRow.className = "btn-row";
    weightRow.innerHTML = `<label>Weight today (kg, manual)
        <input id="todayWeightKg" type="number" min="20" max="400" step="0.1"
          placeholder="${latest?.weightKg ?? "kg"}"></label>`;
    const weightBtn = document.createElement("button");
    weightBtn.type = "button"; weightBtn.className = "btn";
    weightBtn.textContent = "Save weight";
    weightBtn.onclick = async () => {
      const v = +document.getElementById("todayWeightKg")?.value;
      if (!saveManualWeight(todayKey(), v)) { alert("Enter a plausible weight in kg."); return; }
      await persist(); renderAll();
    };
    weightRow.appendChild(weightBtn);
    card.appendChild(weightRow);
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
  return { renderAll, renderWeekStrip, renderProgress, tickButton, counterEl, itemCard, noteEl, sectionTitle, optionalGroup, recentFoods, showCustomDishForm, mealCard, renderChecklist, bodyCard, supplementsCard, bloodWorkNudge };
}
