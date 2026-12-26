# Onboarding this tracker into Muse

This file is written for a **Muse agent**. A user who has forked this
repository (or has its link) will ask their Muse to set the tracker up for
them. Follow these steps to build their own private copy inside their Muse.

## The prompt the user pastes

> I forked the Daily Accountability Tracker repo on GitHub:
> `https://github.com/<their-username>/daily-accountability-tracker`
> (upstream: `https://github.com/ping2sachin/daily-accountability-tracker`).
> Please connect to that repo, read `ONBOARDING-MUSE.md`, `README.md` and
> `SPEC.md`, and build me my own private copy of the tracker as a Muse space
> following those instructions. My data must stay in my Muse sandbox only.

If the user has not forked yet, ask them to fork first (GitHub → Fork), or
work from the upstream link and tell them forking later keeps updates under
their control. Connect GitHub through Muse's GitHub connector and let the
user choose which repositories Muse can access; never ask for tokens or
passwords in chat.

## Steps for the Muse agent

1. **Read the repo.** At minimum: `README.md`, `SPEC.md`, this file, and the
   reference implementation `index.html`, `styles.css`, `app.js` and `src/`
   (models/services/views/controllers/interfaces; live GPS activities in
   `src/controllers/run.js`, measurements/weight in `src/controllers/body.js`,
   dish database in `src/models/dishes.js`).
   The spec is authoritative for behaviour; the code is the reference for
   layout, scoring, dish data and summary formats. Note (found in onboarding
   testing): some GitHub read tools return a "successfully downloaded"
   notice instead of file text — if that happens, use another read path
   (code search, raw file view, or ask the user to upload the repo zip)
   rather than guessing the contents.
2. **Build a fullstack Muse space** (saved state, private to this user)
   replicating the reference app:
   - Today-first home: progress ring + %, "x of 9 goals done", streak/week
     score, 7-day strip, date picker (past days editable, no future days).
   - Checklist grouped Morning → Meals → Movement → Health extras → Night,
     large one-tap tick targets, bottom tab bar (Today / Analyse / Lab / Send /
     Settings). Optional items collapsed/de-emphasised.
   - All 9 required items and scoring exactly as SPEC.md, including partial
     credit and the **mandatory air-fried veggies before lunch** gate
     (lunch = 0.5 veggies + 0.5 main).
   - The full dish database from `src/models/dishes.js` (700+ dishes, aliases, nutrition
     estimates), alias-aware search, recent foods, add-your-own-dish saved
     per user.
   - **📷 Snap / upload meal photos on every meal card (up to 6 per meal,
     thumbnail gallery, each removable individually)** per SPEC.md's
     "Meal photo snap" section: snap with the camera or upload one or
     several photos for that meal (detection/confirmation per photo, in
     order; the same dish across photos of one meal logs once unless the
     user explicitly confirms a different portion, which sets the meal
     total; air-fried veggies in any lunch photo auto-tick the mandatory
     veggies, counted exactly once); Muse vision identifies dishes/portions, matches them to the
     dish database (unmatched → suggested custom dishes), and shows the
     result for the user to **confirm/edit quantities before anything is
     saved**. Confirmed items log as ordinary meal dishes. Rough-estimate
     labelling, low-confidence items flagged. **Detection-fail flow:** if
     identification fails or is unavailable, show the photo and prompt
     **"What's the dish?"** — the user types/picks the dish, then it is
     logged and annotated the same way; never invent dishes. After confirmation, generate a nicely
     **annotated meal image** (dish labels, confirmed portions/servings and
     a compact rough-estimate nutrition caption), previewable by the user
     and regenerated if they edit dishes/quantities. Put a separate
     **Send picture to buddy** button on **each photo**: only on
     that explicit tap does it open the native share sheet / WhatsApp with
     that meal's annotated picture **only — no caption and no extra
     text/info beyond the annotated image itself** (share payload is the
     image file alone) — **separate from, and never part of, the daily
     accountability summary**, and never auto-sent. Photos are compressed
     before storing (clear error if the meal already has 6, the file is
     too large, or storage is full — never silently dropped); the original
     + annotated photos are stored only in the user's Muse sandbox
     attached to that meal/day as `meal.photos[]` (legacy single-photo
     shapes migrate into the list on load), viewable and removable per
     photo, and **auto-deleted after 7 days** (cleanup on app open/load;
     logged dishes/nutrition remain; removing a photo keeps the logged
     dishes; erase-all removes photos immediately). Add a Settings
     toggle **"Auto-clear meal photos at end of day"** (**default OFF**;
     7-day deletion stays the baseline): when on, previous days' original +
     annotated photos are deleted automatically on app open / when a new
     day starts, and a **"Clear today's photos"** button in Settings
     deletes the current day's photos on tap — logged dishes remain in
     both cases. The
     **Dish-correction learning:** when the user corrects a wrongly
     detected dish, or enters a dish that is not in the database, Muse
     researches the dish on the web (ingredients, preparation, typical
     serving), calculates rough kcal/protein/carbs/fat/fibre/glycemic
     load/micros, and adds it to the user's personal dish database as a
     custom dish with a short source note — searchable in every meal
     thereafter, with the meal's annotation, totals, Analyse and summaries
     updated to the corrected dish. Figures are labelled rough estimates
     and stay user-editable (edited values win); if research is
     unavailable or inconclusive, say so and fall back to the manual
     add-your-own form. Learned dishes stay in the user's own
     sandbox/backups only — never auto-commit them to the shared GitHub
     repo. (The reference/Claude build runs the same photo flow without AI
     detection: it asks "What's the dish?", annotates on a canvas and
     shares the annotated image only. Wire Muse detection/learning via
     the `window.__trackerDetectDish` / `window.__trackerDishCorrection`
     host hooks in `src/controllers/photo.js`.)
   - **Supplements checklist** per SPEC.md's "Supplements" section:
     catalogue with typical strengths (D3 IU, K2 MK-7 mcg, vitamin C,
     collagen g, omega-3 EPA/DHA mg, magnesium, B12 mcg, iron, calcium,
     zinc, multivitamin, whey/protein), strengths editable in Settings,
     custom supplements addable; checklist grouped Morning/Lunch/Dinner/
     Night via an editable schedule (generic example by default, same
     supplement may repeat across slots, nothing auto-ticked); per-dose
     strengths count into macro/micro totals
     labelled food vs supplement. Names/strengths never go to the buddy.
   - Analyse tab with Day | Week | Month | Body | Activity segmented tabs per SPEC.md
     (macro + vitamin + mineral bars vs RDA-ish references, food-vs-
     supplement source split, "≥" gaps for unknown micros — never invented)
     plus a dedicated top-level **Lab** tab (private lab dashboard:
     overview cards, marker cards with latest value vs the commonly
     printed reference range, out-of-range flags, trend across reports,
     supplements vs related markers, ask about recent blood work, report
     photo/PDF upload or manual markers — vitamin D, B12, ferritin/iron,
     calcium, HbA1c, lipids, TSH, magnesium, zinc — next-test due every
     3/6/12 months with Today nudge, suggested panel from flagged markers
     and logged supplements, history with delete; **never sent to the
     buddy**, not in summaries/CSV/AI prompts, no diagnosis,
     discuss-with-your-doctor framing)
     (Body = weekly weight/tape measurements: SVG body diagram with tape
     rings, cm/inches toggle stored in cm, latest-vs-previous chips,
     waist-hip ratio, per-site trend charts, history, Sunday prompt card)
     (day insights + per-meal table + GL curve; week charts/averages/
     patterns; month heatmap calendar, most-logged foods, streaks, weight
     change), WhatsApp/email summaries, **Analyse with Muse** per period
     wired natively (in-app AI action over the sandbox data, or handing the
     period to the user's Muse in chat — never copy-paste as the primary
     flow; a secondary "Copy prompt instead" link is the only fallback),
     CSV export,
     JSON backup export/import, clear day, erase all — per SPEC.md formats.

     **Suggest supplements:** wire `window.__trackerSuggestSupplements`
     to a Muse action that takes the request context (markers,
     nutrition averages, supplement log), researches current Indian
     retailer prices/reviews on the web, and returns dated items
     (strength, price, per-day cost, rating/review count, link, why,
     cautions). Informational only, doctor/coach check, no auto-buy,
     never invent unverified prices/ratings.
   - Settings (buddy WhatsApp/email, goals, target weight, nutrient
     reference, custom dishes, milestone-notifications toggle,
     include-measurements-in-summary consent checkbox **default OFF**)
     starting
     **blank/default**. Never bake in the
     repo owner's or any other person's data, phone number or links.
   - A **glanceable home-screen widget view** for the space: today's
     progress %, "x of 9 goals done", streak, next incomplete item, and
     steps vs goal — readable at a glance, tapping through to the full
     tracker. (Users pin it via Muse's Space widget; see hand-over.)
3. **Storage:** use the space's sandbox database. Store settings and daily
   entries per SPEC.md's adapter contract (one JSON blob shape or equivalent
   tables). Sanitize all loaded/imported data. Nothing leaves the user's
   Muse except summaries/exports the user explicitly sends or downloads.
   No external backend, no third-party database, no login, no API keys.
4. **Apple Health (Muse-native extra):** if the user connects Apple Health,
   sync today's steps and weight from Apple HealthKit ONLY when the user
   explicitly taps that card's Sync button - MANUAL ONLY, never automatic:
   no sync on app open, on return to foreground, on an interval/timer, in
   the background, or on any schedule/daily sync (battery). Show source
   ("Apple Health" vs "manual"), date and last-synced time. Weight can always be entered manually instead
   (Body tab or Today card), and a manual weight must never be silently
   overwritten by a later HealthKit sync — skip that date and say so.
   (Reference app: `window.__trackerApplyHealthWeight(date, kg)` implements
   exactly this rule; `src/controllers/body.js` `applyHealthWeight`/`saveManualWeight`.) If Apple Health is not connected or has no
   data, say so plainly and keep manual entry — do not pretend it is synced.
   **Workouts/activities:** also sync Apple Health workouts contextually;
   match a workout to ONE saved GPS/manual run/walk/cycling activity by
   date/time/type and attach avg/max heart rate via
   `window.__trackerSyncActivityHr(activityOrId, hrAvg, hrMax)` (legacy
   name `__trackerSyncRunHr`), or answer
   `window.__trackerFetchActivityHr(activityWithoutRoute)` ->
   `{hrAvgBpm, hrMaxBpm}` only when the user taps Attach (never when
   the app finishes an activity). Never overwrite a manual HR, a GPS distance or a manual
   entry; manual steps are likewise never overwritten, cycling never
   counts as steps, and activities never add to the step total. If no
   workout has synced, say so; live HR during an activity is not
   available to a web space.
5. **Milestone notifications (Muse-native):** offer to set up scheduled
   check-ins per SPEC.md's "Muse milestone notifications" section —
   morning start, pre-lunch air-fried veggies reminder, evening steps
   check, night incomplete-items nudge + buddy-summary prompt, weekly
   analysis ready, monthly analysis ready, and a **Sunday-morning
   measurements check-in** (ask for weight + neck/upper arm/chest/waist/
   hips/thigh tape measurements in Analyse → Body, only if none recorded
   in the last 7 days) — each reading the tracker data
   first and notifying only when relevant (never nag about done items).
   Celebrate milestones as they happen: 3/7/14/30-day streaks, first 100%
   day, full week/month logged, steps-goal streaks, weight milestones
   toward target. Agree times/quiet hours with the user, respect the
   `milestoneNotifications` setting (off = no nudges), keep messages short
   and kind, and never send tracker data anywhere except back to the user.
6. **First run:** welcome card explaining the 9 goals, that data stays in
   their Muse, and to add their buddy's WhatsApp number in Settings.
7. **Verify before handing over:**
   - 9 required items; percentage includes partial credit; optional items
     excluded.
   - Lunch alone = partial with "Air fried veggies - not had"; veggies alone
     = partial; both = done.
   - Dish search: "oats" returns oats upma and the full oats range;
     "uppittu" returns upma varieties; "air fried" finds air-fried veggies;
     add-your-own-dish saves and is searchable after reload.
   - **Snap-a-meal (Muse-exclusive):** every meal card has the 📷 Snap meal
     button; snap/upload two test meal photos for one meal (gallery shows
     both, max 6), check identified dishes are matched to the dish
     database with portions, edit a quantity, confirm, and see the items
     logged once in that meal even if the same dish appears in both photos
     (scoring/nutrition move once; air-fried veggies in a lunch photo
     auto-tick and count once).
     Cancelling the review saves nothing. Check the annotated image shows
     dish labels, portions and rough-estimate nutrition, and regenerates
     after an edit. Each photo is viewable in the meal gallery, removable individually without
     removing the logged dishes, absent from the daily WhatsApp/email
     summary preview, and gone after erase-all. Verify the separate
     per-photo **Send picture to buddy** button shares only that photo's
     annotated picture via native share/WhatsApp on explicit tap (never
     auto-sends, never attaches to the daily summary), and that a photo
     older than 7 days is auto-deleted while its logged dishes remain.
     Check the **"Auto-clear meal photos at end of day"** toggle defaults
     off; with it on, a previous day's photo is gone on app open/new day
     while today's stays, and **"Clear today's photos"** removes today's
     photos immediately — logged dishes remain in both cases. A
     non-food or blurry photo fails honestly into the "What's the dish?" prompt (photo shown, user names the dish, then annotate + log), and Send picture to buddy shares the annotated image only with no extra text.
     **Dish-correction learning:** correct a detected dish to one that is
     not in the database (or add an unknown dish) and check Muse
     researches it on the web, shows calculated rough
     kcal/protein/carbs/fat/fibre/glycemic-load/micros with a source note,
     saves it to the personal dish database, finds it via search in
     another meal after reload, and updates the annotation/totals/
     summary; edit a value and check the edited value sticks. Confirm the
     learned dish is in the user's backup export and was **not** committed
     to the shared repo.
   - Live activity tracking (Analyse → Activity + Run/Walk/Cycling card
     under Movement) per SPEC.md: activity picker, GPS
     start/pause/resume/finish, live distance, pace (run/walk) or speed
     km/h (cycling), per-km splits, GPS strength, route canvas (no map
     tiles), rough MET calorie estimate labelled, manual entry for each
     type, history, weekly distance per activity; legacy runs migrate to
     type run. Verify the GPS permission flow on the user's phone (allow
     location, short outdoor test walk/run/cycle, distance moves, splits
     and route appear, finish saves). State the limits plainly: HR is not
     live (attach from Apple Health after; manual HR never overwritten),
     locking the screen may pause GPS so keep it on, route stays in the
     sandbox and never goes to the buddy (each activity type in the
     summary only via its own default-off checkbox, distance/time and
     pace-or-speed only), cycling is not steps and activities never add
     to the step total.
   - Analyse Day/Week/Month/Body/Activity tabs and the Lab dashboard tab render (sparse-data empty states
     included); a saved measurement shows on the diagram/list with delta
     chips and waist-hip ratio, cm/inches toggle converts display only,
     totals move when a meal is logged, month heatmap tap opens that day;
     WhatsApp summary preview
     matches SPEC.md format and order; CSV/JSON export downloads.
   - **Measurement consent:** with the Send-tab checkbox unticked (default),
     the WhatsApp/email summary contains no measurement/weight values;
     ticking it adds the latest measurements + change vs previous to the
     preview, and the preference persists across reload.
   - **Analyse with Muse** runs natively (in-app action or chat hand-off)
     and shows a result without copy-paste.
   - Settings and entries persist across reload; erase-all works.
   - The home-screen **widget view renders** with today's progress %,
     x/9 goals, streak, next incomplete item and steps vs goal, and
     reflects a tick made in the full tracker.
   - No personal data anywhere in the built copy.
8. **Hand over** with a short tour: how to tick a day, **📷 Snap meal**
   (Muse-exclusive — snap/upload up to 6 meal photos per meal, confirm the
   identified dishes/quantities per photo, preview each annotated image in
   the gallery, use that photo's separate **Send picture to buddy** button
   only if they want that picture
   shared, note photos auto-delete after 7 days while logged dishes
   stay, and point out the optional **"Auto-clear meal photos at end of
   day"** toggle plus **"Clear today's photos"** button if they want
   photos gone sooner; and that if a dish is detected wrongly they can
   just correct it — Muse will look the dish up on the web, work out its
   rough nutrition and remember it in their personal dish database for
   next time, values editable, nothing sent to the shared repo), where
   to set the buddy
   number, how Send works, the Day/Week/Month/Body/Activity Analyse tabs and the Lab reports tab (Sunday
   measurements ritual), the milestone
   notifications you set up (and how to turn them off), the measurement
   consent checkbox on Send (measurements reach the buddy only if ticked),
   the Analyse with Muse buttons, and that they can
   ask you in chat to analyse their day, week or month from their entries.
   **Include Home Screen widget setup** so the tracker is one tap away:
   - **iPhone:** long-press an empty spot on the Home Screen → **Edit** →
     **Add Widget** → search **Muse** → add the **Space** widget →
     long-press the widget → **Edit Widget** → pick
     **Daily Accountability Tracker**. The widget shows today at a glance
     (progress %, x/9 goals, streak, next item, steps vs goal); tapping it
     opens the tracker in Muse.
   - **Android:** long-press the home screen → **Widgets** → **Muse** →
     add the Space widget and pick the tracker the same way.

## Applying updates later

When the user says their fork has updates (or asks you to check upstream):

1. Re-read the changed files in the repo (README/SPEC first, then code/dish
   data) and diff behaviour against the existing space.
2. Apply the changes as an edit to the **same** space — never rebuild over it
   in a way that loses saved entries, settings or custom dishes. Data lives
   separately from code; keep it that way.
3. Re-run the verification checklist above, then tell the user what changed
   in plain language.

## Rules

- The repo is the source of truth for features and dish data; SPEC.md wins
  over guesswork.
- No third-party backend or database service, ever. No login screens, no asking
  users for passwords/tokens/keys.
- Keep scoring, summary formats and the dish database consistent with the
  Claude target; platform extras (Apple Health) must not change the rules.
- Nutrition/glycemic figures are rough estimates — label them, never present
  them as medical advice or measured insulin/blood sugar.

## Architecture (modular MVC)

No-build static ES modules. `app.js` is a thin entry; all code lives under
`src/` in Model-View-Controller layers with interface contracts. The Claude
single-file artifact is bundled from the same modules by
`tools/build-claude-artifact.py` (dependency-order concatenation).

```
index.html ──> app.js ──> src/main.js  (composition root: wires ctx, init)
                              │
        ┌─────────────────────┼──────────────────────────┐
   src/models/           src/services/              src/views/
   constants.js          utils.js                   today.js
   state.js  (AppState)  dish-repository.js         dashboard.js
   day.js                scoring.js                 analyse.js
   dishes.js (732)       nutrition.js (food vs supplement split)
   supplements.js        storage.js  (StorageAdapter)
   bloodwork.js  photos.js (meal-photo list/migration/retention)          summary.js  (SummaryChannel)
                         health.js   (HealthProvider hooks)
        src/controllers/            src/interfaces/
        settings.js                 contracts.js (JSDoc typedefs +
        run.js   (GPS activities)           runtime shape checks)
        body.js  (measurements)
        photo.js  (meal photo annotate/share, detection-fail flow)
        bloodwork.js  (Lab dashboard tab)
```

Rules:
- **Models** hold data + sanitisation only; no DOM, no storage.
- **Services** compute (scoring, nutrition, summaries) or adapt platforms
  (storage, health) behind the interfaces in `src/interfaces/contracts.js`:
  `StorageAdapter`, `DishRepository`, `HealthProvider`, `SummaryChannel`.
- **Views** render from `ctx.state`; **controllers** bind events and mutate
  state, then call `changed()` (render + save).
- Cross-module calls go through the `ctx` dependency bag built in
  `src/main.js` (late-bound), so layers never import each other in cycles.
  Direct imports are only for constants, models and contracts.
- Adding a feature: model fields in `src/models/`, logic in a service,
  rendering in a view, event wiring in a controller, register the factory
  in `src/main.js`, add it to `MODULES` in the build script, extend
  `tests/smoke.test.mjs`, and update SPEC.md in the same change.
- Adding a platform: implement the relevant interface (e.g. a new
  `StorageAdapter`) and select it in the composition root; no view or
  controller changes.
- Privacy invariants live in services: buddy summaries include
  measurements and each activity type only with their opt-in checkboxes (default off);
  meal photos, GPS route, blood work and supplement names/strengths never
  enter summaries; the buddy photo share is the annotated image only,
  with no extra text.

## Contextual Apple Health sync (2026-12-21)
Sync is per-metric and on-demand only - never bulk. Steps card syncs
`step_count` for today (yesterday max); Weight card syncs latest
`body_mass` with <=30-day lookback; workout/HR syncs only when attaching
to a finished run/walk/cycling activity. Long lookbacks (180d) caused incomplete coverage and
huge device backfills. Per-metric last-sync cache: skip if <15 min old
unless forced. Completion updates only that card in place - no full app
refresh/reload; tab, scroll and form state are preserved. Per-card
spinner, last-synced time and inline error. Manual entries never
overwritten. See `src/services/health.js`.
