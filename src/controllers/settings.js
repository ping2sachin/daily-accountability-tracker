// Settings + static event binding controller (tabs, date, send, settings form, import/export, erase).
import { DEFAULT_SETTINGS } from "../models/constants.js";
import { allSupplements, sanitizeCustomSupplements, sanitizeSupplementSchedule, SUPPLEMENT_TIMES } from "../models/supplements.js";
import { sanitizeBloodWork, emptyBloodWork } from "../models/bloodwork.js";
import { sanitizeSupplementSuggestions } from "../models/supplement-suggestions.js";
import { clearDayPhotos, entriesWithoutPhotos } from "../models/photos.js";
import { ACTIVITY_TYPES, activitySummaryOptIns } from "../models/activities.js";
export function createSettingsController(ctx) {
  const { $, LEGACY_KEY, STORAGE_KEY, addDays, emptyDay, analyseName, bindAnalyseButtons, buildSummary, changed, csvExport, day, download, esc, goals, measurementsFromEntries, persist, prettyDate, renderAll, renderDashboard, renderLab, sanitizeDay, sanitizeMeasurements, sanitizeRuns, sanitizeSettings, saveSettings, storage, todayKey, weeklySummary } = ctx;
  function syncMeasurementCheckbox() {
    const on = ctx.state.settings.includeMeasurementsInSummary === true;
    for (const id of ["includeMeasurements", "setIncludeMeasurements"]) {
      const el = $(id); if (el) el.checked = on;
    }
  }
  // Per-activity buddy-summary opt-ins (run/walk/cycling, all default off).
  const activityCheckboxIds = (type) => [
    `includeActivity${type[0].toUpperCase()}${type.slice(1)}`,
    `setIncludeActivity${type[0].toUpperCase()}${type.slice(1)}`];
  function syncRunCheckbox() {
    const optIns = activitySummaryOptIns(ctx.state.settings);
    for (const type of ACTIVITY_TYPES)
      for (const id of activityCheckboxIds(type)) {
        const el = $(id); if (el) el.checked = optIns[type] === true;
      }
  }
  const syncActivityCheckboxes = syncRunCheckbox;
  async function setIncludeActivity(type, on) {
    if (!ACTIVITY_TYPES.includes(type)) return;
    ctx.state.settings.includeActivitiesInSummary = {
      ...activitySummaryOptIns(ctx.state.settings), [type]: on === true };
    ctx.state.settings.includeRunsInSummary =
      ctx.state.settings.includeActivitiesInSummary.run;
    syncRunCheckbox();
    const preview = $("summaryPreview");
    if (preview) preview.textContent = buildSummary();
    try { await persist(); } catch { /* preference applies this session */ }
  }
  const setIncludeRuns = (on) => setIncludeActivity("run", on);
  async function setIncludeMeasurements(on) {
    ctx.state.settings.includeMeasurementsInSummary = on === true;
    syncMeasurementCheckbox();
    const preview = $("summaryPreview");
    if (preview) preview.textContent = buildSummary();
    try { await persist(); } catch { /* preference applies this session */ }
  }
  function fillSettingsForm() {
    $("setBuddyWhatsapp").value = ctx.state.settings.buddyWhatsapp;
    $("setBuddyEmail").value = ctx.state.settings.buddyEmail;
    $("setStepsGoal").value = ctx.state.settings.goals.stepsGoal;
    $("setHotWaterGoal").value = ctx.state.settings.goals.hotWaterGoal;
    $("setBreaksGoal").value = ctx.state.settings.goals.breaksGoal;
    $("setTargetWeight").value = ctx.state.settings.goals.targetWeightKg ?? "";
    $("setReference").value = ctx.state.settings.goals.reference;
    $("setMilestoneNotifications").checked = ctx.state.settings.milestoneNotifications !== false;
    $("setIncludeMeasurements").checked = ctx.state.settings.includeMeasurementsInSummary === true;
    syncMeasurementCheckbox();
    const setAutoClear = $("setAutoClearMealPhotos");
    if (setAutoClear) setAutoClear.checked =
      ctx.state.settings.autoClearMealPhotosDaily === true;
    syncRunCheckbox();
    renderSupplementSettings();
    const list = $("customDishList");
    if (list) {
      list.innerHTML = "";
      const dishes = ctx.state.settings.customDishes || [];
      if (!dishes.length) list.innerHTML = '<p class="muted small-text">No custom dishes yet.</p>';
      for (const dish of dishes) {
        const row = document.createElement("div"); row.className = "dish-row";
        row.innerHTML = `<span class="name">${esc(dish.name)} <span class="muted small-text">${esc(dish.serving)} · ~${dish.kcal} kcal</span></span>`;
        const del = document.createElement("button"); del.type = "button";
        del.className = "btn small ghost"; del.textContent = "Delete";
        del.onclick = async () => {
          ctx.state.settings.customDishes = ctx.state.settings.customDishes.filter((d) => d.name !== dish.name);
          try { await saveSettings(); } catch { /* keep local removal */ }
          fillSettingsForm(); renderAll();
        };
        row.appendChild(del); list.appendChild(row);
      }
    }
  }
  // Supplement strengths are editable to match the user's own label; custom
  // supplements can be added with their main nutrient per serving.
  function renderSupplementSettings() {
    const root = $("supplementSettings");
    if (!root) return;
    root.innerHTML = "";
    for (const def of allSupplements(ctx.state.settings)) {
      const row = document.createElement("div"); row.className = "supplement-row";
      const label = document.createElement("label");
      label.textContent = `${def.name} (${def.unit}) `;
      const input = document.createElement("input");
      input.type = "number"; input.min = "0"; input.step = "any"; input.value = def.strength;
      input.setAttribute("aria-label", `${def.name} strength in ${def.unit}`);
      input.onchange = async () => {
        const v = +input.value;
        if (!(v > 0)) { input.value = def.strength; return; }
        ctx.state.settings.supplementStrengths = {
          ...(ctx.state.settings.supplementStrengths || {}), [def.id]: v };
        try { await saveSettings(); } catch { /* applies this session */ }
        renderAll();
      };
      label.appendChild(input); row.appendChild(label);
      if (def.custom) {
        const del = document.createElement("button"); del.type = "button";
        del.className = "btn small ghost"; del.textContent = "Delete";
        del.onclick = async () => {
          ctx.state.settings.customSupplements =
            (ctx.state.settings.customSupplements || []).filter((s) => s.id !== def.id);
          try { await saveSettings(); } catch { /* keep local removal */ }
          fillSettingsForm(); renderAll();
        };
        row.appendChild(del);
      }
      root.appendChild(row);
    }
    renderSupplementScheduleSettings(root);
    const addBtn = $("addCustomSupplementBtn");
    if (addBtn && !addBtn.dataset.bound) {
      addBtn.dataset.bound = "1";
      addBtn.onclick = async () => {
        const name = $("customSupplementName").value.trim();
        const strength = +$("customSupplementStrength").value;
        const unit = $("customSupplementUnit").value.trim() || "serving";
        const nutrient = $("customSupplementNutrient").value;
        const msg = $("customSupplementMessage");
        if (!name || !(strength > 0)) { msg.textContent = "Give it a name and a strength."; return; }
        const def = sanitizeCustomSupplements([{
          name, strength, unit, serving: "1 serving",
          nutrients: nutrient ? { [nutrient]: strength } : {},
        }])[0];
        if (!def) { msg.textContent = "That name clashes with a built-in supplement."; return; }
        ctx.state.settings.customSupplements =
          [...(ctx.state.settings.customSupplements || []), def];
        try { await saveSettings(); } catch { /* kept for the session */ }
        msg.textContent = `Added ${def.name}. Tick it on Today when you take it.`;
        fillSettingsForm(); renderAll();
      };
    }
  }
  // Schedule editor: time-of-day slots for the Today checklist. Entries
  // are editable (time, note), deletable, and addable; the same supplement
  // can sit in several slots. Strengths are edited in the list above.
  function renderSupplementScheduleSettings(root) {
    const schedule = sanitizeSupplementSchedule(ctx.state.settings.supplementSchedule);
    ctx.state.settings.supplementSchedule = schedule;
    const head = document.createElement("h4");
    head.textContent = "Daily schedule (Morning / Lunch / Dinner / Night)";
    root.appendChild(head);
    const defs = allSupplements(ctx.state.settings);
    const save = async () => {
      try { await saveSettings(); } catch { /* applies this session */ }
      fillSettingsForm(); renderAll();
    };
    for (const entry of schedule) {
      const def = defs.find((d) => d.id === entry.supplementId);
      const row = document.createElement("div"); row.className = "supplement-schedule-row";
      const name = document.createElement("span");
      name.textContent = def ? `${def.name} — ${def.strength} ${def.unit}` : entry.supplementId;
      const time = document.createElement("select");
      time.setAttribute("aria-label", `Time of day for ${name.textContent}`);
      for (const t of SUPPLEMENT_TIMES) {
        const opt = document.createElement("option");
        opt.value = t.id; opt.textContent = t.label; opt.selected = t.id === entry.timeOfDay;
        time.appendChild(opt);
      }
      time.onchange = () => { entry.timeOfDay = time.value; save(); };
      const note = document.createElement("input");
      note.type = "text"; note.value = entry.note; note.placeholder = "note (e.g. with food)";
      note.setAttribute("aria-label", `Note for ${name.textContent}`);
      note.onchange = () => { entry.note = note.value.trim().slice(0, 80); save(); };
      const del = document.createElement("button");
      del.type = "button"; del.className = "btn small ghost"; del.textContent = "Remove";
      del.onclick = () => {
        ctx.state.settings.supplementSchedule =
          schedule.filter((e) => e.entryId !== entry.entryId);
        save();
      };
      row.append(name, time, note, del);
      root.appendChild(row);
    }
    const addRow = document.createElement("div"); addRow.className = "supplement-schedule-row";
    const pick = document.createElement("select");
    pick.setAttribute("aria-label", "Supplement to add to schedule");
    for (const def of defs) {
      const opt = document.createElement("option");
      opt.value = def.id; opt.textContent = def.name;
      pick.appendChild(opt);
    }
    const pickTime = document.createElement("select");
    pickTime.setAttribute("aria-label", "Time of day for new schedule entry");
    for (const t of SUPPLEMENT_TIMES) {
      const opt = document.createElement("option");
      opt.value = t.id; opt.textContent = t.label;
      pickTime.appendChild(opt);
    }
    const add = document.createElement("button");
    add.type = "button"; add.className = "btn small"; add.textContent = "Add to schedule";
    add.onclick = () => {
      ctx.state.settings.supplementSchedule = sanitizeSupplementSchedule([
        ...schedule,
        { entryId: `${pickTime.value}-${pick.value}-${Date.now()}`,
          supplementId: pick.value, timeOfDay: pickTime.value, note: "" },
      ]);
      save();
    };
    addRow.append(pick, pickTime, add);
    root.appendChild(addRow);
  }
  function readSettingsForm() {
    ctx.state.settings = { ...ctx.state.settings,
      buddyWhatsapp: $("setBuddyWhatsapp").value.trim(),
      buddyEmail: $("setBuddyEmail").value.trim(),
      milestoneNotifications: $("setMilestoneNotifications").checked,
      includeMeasurementsInSummary: $("setIncludeMeasurements").checked,
      includeActivitiesInSummary: Object.fromEntries(ACTIVITY_TYPES.map((type) =>
        [type, $(activityCheckboxIds(type)[1])?.checked === true])),
      includeRunsInSummary: $("setIncludeActivityRun")?.checked === true,
      autoClearMealPhotosDaily: $("setAutoClearMealPhotos")?.checked === true,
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
        ctx.state.analysisTab = b.dataset.analysisTab;
        if (ctx.state.analysisTab === "month" && !ctx.state.analysisMonth) ctx.state.analysisMonth = ctx.state.selectedDate.slice(0, 7);
        renderDashboard();
      };
    });
    document.querySelectorAll(".tab").forEach((tab) => {
      tab.onclick = () => {
        document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
        for (const name of ["checklist", "dashboard", "lab", "send", "settings"])
          $(`tab-${name}`).classList.toggle("hidden", name !== tab.dataset.tab);
        if (tab.dataset.tab === "dashboard") renderDashboard();
        if (tab.dataset.tab === "lab") renderLab();
        if (tab.dataset.tab === "send") $("summaryPreview").textContent = buildSummary();
        window.scrollTo({ top: 0, behavior: "smooth" });
      };
    });
    $("prevDay").onclick = () => { ctx.state.selectedDate = addDays(ctx.state.selectedDate, -1); renderAll(); };
    $("nextDay").onclick = () => {
      if (ctx.state.selectedDate < todayKey()) { ctx.state.selectedDate = addDays(ctx.state.selectedDate, 1); renderAll(); }
    };
    $("todayBtn").onclick = () => { ctx.state.selectedDate = todayKey(); renderAll(); };
    $("datePicker").onchange = (e) => {
      if (e.target.value && e.target.value <= todayKey()) { ctx.state.selectedDate = e.target.value; renderAll(); }
    };
    $("welcomeDismiss").onclick = async () => {
      ctx.state.settings.onboarded = true;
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
      const digits = ctx.state.settings.buddyWhatsapp.replace(/\D/g, "");
      const number = digits.length === 10 ? `91${digits}` : digits;
      const url = number
        ? `https://wa.me/${number}?text=${encodeURIComponent(buildSummary())}`
        : `https://wa.me/?text=${encodeURIComponent(buildSummary())}`;
      window.open(url, "_blank", "noopener");
    };
    $("emailBtn").onclick = () => {
      readSettingsForm();
      const subject = encodeURIComponent(`Daily Accountability — ${prettyDate(ctx.state.selectedDate)}`);
      const body = encodeURIComponent(`${buildSummary()}\n\n--- Weekly ---\n${weeklySummary()}`);
      location.href = `mailto:${encodeURIComponent(ctx.state.settings.buddyEmail)}?subject=${subject}&body=${body}`;
    };
    $("copySummaryBtn").onclick = async () => { await navigator.clipboard.writeText(buildSummary()); alert("Summary copied."); };
    $("includeMeasurements").onchange = (e) => setIncludeMeasurements(e.target.checked);
    $("setIncludeMeasurements").onchange = (e) => setIncludeMeasurements(e.target.checked);
    for (const type of ACTIVITY_TYPES)
      for (const id of activityCheckboxIds(type)) {
        const el = $(id);
        if (el) el.onchange = (e) => setIncludeActivity(type, e.target.checked);
      }
    const sendAnalyse = $("analyseBtn");
    if (sendAnalyse) {
      sendAnalyse.textContent = `✨ Analyse day with ${analyseName()}`;
      bindAnalyseButtons(document);
    }
    const clearPhotosBtn = $("clearTodayPhotosBtn");
    if (clearPhotosBtn) clearPhotosBtn.onclick = () => {
      const removed = clearDayPhotos(day());
      changed();
      const msg = $("clearTodayPhotosMessage");
      if (msg) msg.textContent = removed
        ? `Removed ${removed} photo${removed === 1 ? "" : "s"} from today — logged dishes stay.`
        : "No meal photos today.";
    };
    const autoClearToggle = $("setAutoClearMealPhotos");
    if (autoClearToggle) autoClearToggle.onchange = async () => {
      ctx.state.settings.autoClearMealPhotosDaily = autoClearToggle.checked === true;
      try { await persist(); } catch { /* preference applies this session */ }
      renderAll(); // photo sections prune previous days when this is on
    };
    $("csvBtn").onclick = csvExport;
    $("backupBtn").onclick = () => download("daily-accountability-backup.json",
      // Photos never leave the user's own storage in an export.
      JSON.stringify({ version: 6, settings: ctx.state.settings, entries: entriesWithoutPhotos(ctx.state.entries), measurements: ctx.state.measurements, runs: ctx.state.runs, bloodWork: ctx.state.bloodWork }, null, 2), "application/json");
    $("importInput").onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try {
        const raw = JSON.parse(await file.text());
        if (!raw || typeof raw !== "object" || typeof raw.entries !== "object") throw new Error("Not a tracker backup file.");
        if (raw.settings && typeof raw.settings === "object") {
          ctx.state.settings = sanitizeSettings(raw.settings);
          fillSettingsForm(); await saveSettings();
        }
        for (const [key, value] of Object.entries(raw.entries)) {
          if (/^\d{4}-\d{2}-\d{2}$/.test(key)) ctx.state.entries.set(key, sanitizeDay(value));
        }
        if (Array.isArray(raw.measurements))
          ctx.state.measurements = sanitizeMeasurements([...ctx.state.measurements, ...raw.measurements]);
        else if (!ctx.state.measurements.length) ctx.state.measurements = measurementsFromEntries();
        if (Array.isArray(raw.runs)) ctx.state.runs = sanitizeRuns([...ctx.state.runs, ...raw.runs]);
        if (raw.bloodWork) { ctx.state.bloodWork = sanitizeBloodWork(raw.bloodWork); ctx.state.bloodWork.suggestions = sanitizeSupplementSuggestions(ctx.state.bloodWork.suggestions); }
        await persist();
        ctx.state.selectedDate = todayKey(); renderAll();
        alert("Backup imported.");
      } catch (err) { alert(`Import failed: ${err.message}`); }
      e.target.value = "";
    };
    $("clearDayBtn").onclick = async () => {
      if (!confirm(`Clear ${prettyDate(ctx.state.selectedDate)}? Body measurements are kept.`)) return;
      const body = day().body;
      ctx.state.entries.set(ctx.state.selectedDate, { ...emptyDay(), body });
      changed();
    };
    $("eraseAllBtn").onclick = async () => {
      if (!confirm("Erase ALL your tracker ctx.state.entries and ctx.state.settings? This cannot be undone.")) return;
      try {
        await storage.delete(STORAGE_KEY);
        await storage.delete(LEGACY_KEY);
        ctx.state.entries = new Map(); ctx.state.measurements = []; ctx.bodyTracker.reset();
        ctx.state.runs = []; ctx.runTracker.reset();
        ctx.state.bloodWork = emptyBloodWork();
        ctx.state.settings = structuredClone(DEFAULT_SETTINGS);
        fillSettingsForm(); renderAll(); alert("All tracker data erased.");
      } catch (e) { alert(`Erase failed: ${e.message}`); }
    };
  }
  return { syncMeasurementCheckbox, syncRunCheckbox, syncActivityCheckboxes, setIncludeRuns, setIncludeActivity, setIncludeMeasurements, fillSettingsForm, readSettingsForm, bindStaticEvents, renderSupplementSettings };
}
