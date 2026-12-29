# Daily Accountability Tracker

A daily health and nutrition accountability tracker: tick off water, meals,
steps, workout and night routine in under a minute a day, see a
macro/micro-nutrient dashboard with an estimated glycemic-load curve, and send
the day's summary to your buddy on WhatsApp.

**There is no backend, no database service and no login of our own.** The app
runs natively inside the AI assistant you already use — **Claude** or
**Muse** — and your entries, measurements, activities (run/walk/cycling, including routes), buddy details and custom dishes
stay in *your own* Claude account, Muse sandbox, or browser. Nobody else,
including the person who shared this repo with you, can see them.

## The fork-and-onboard model

This GitHub repository is the single source of truth for the app. To use it:

1. **Fork this repository** to your own GitHub account (or just keep the link
   handy — forking means updates and your own tweaks stay under your control).
2. **Pick your platform** and follow its onboarding file. In both cases you
   connect your assistant to GitHub (or paste the repo link) and ask it to
   follow the onboarding instructions in this repo:
   - **Muse:** read [ONBOARDING-MUSE.md](ONBOARDING-MUSE.md) — it contains
     the exact prompt to paste to your Muse.
   - **Claude:** read [ONBOARDING-CLAUDE.md](ONBOARDING-CLAUDE.md) — same, for
     Claude.
3. Your assistant builds **your own private copy** inside your Claude/Muse
   from this code and [SPEC.md](SPEC.md). From then on it is yours: your
   data, your settings, your buddy's number — none of it is baked into the
   code and none of it leaves your sandbox.

There is no shared server and no shared instance where everyone logs in. Each
person's copy is independent, which is exactly what keeps the data private.

## Privacy model

- No accounts, passwords, API keys or third-party backends anywhere in this
  repo.
- In Claude, data is stored with Claude artifact persistent storage
  (`window.storage`, `shared=false`), so it is private to each user's Claude
  account.
- In Muse, data is stored in the user's own Muse sandbox database; Apple
  Health steps/weight can sync in through Muse with manual fallback.
- Opened as a plain web page, the same code falls back to browser
  `localStorage` on that device.
- The only time data leaves is when *you* tap Send (WhatsApp/email summary to
  your buddy) or download an export.

## Features

- **9 required daily goals** with partial credit (half-done counts, shown
  amber ⚠️): hot water, jeera water, breakfast, lunch, dinner, steps, night
  detox, meditation, yoga nidra.
- **Air-fried veggies are mandatory before lunch** — lunch is only complete
  with the veggies plus a lunch main; either alone is half credit.
- Optional items that never hurt your percentage: midday/evening snacks,
  workout (running/walking/cycling, functional, strength, burpees), calf
  raises and eye-blinking breaks, supplements, soaked nuts, neuro mints
  (macro/micro tracking only, never in summaries).
- **700+ dish database** — North/South Indian, Karnataka, Maharashtrian,
  Gujarati, Punjabi, Bengali, Kerala, Andhra/Telangana, chaat, sweets,
  fruits, nuts, dairy, eggs, meat/fish, continental, Chinese, beverages,
  millets and protein foods — with serving, kcal, protein, carbs, fat, fibre
  and glycemic-load estimates, alias-aware search (uppittu, avalakki, badam,
  beeda…), recent-foods shortcuts and **add-your-own-dish** for anything
  missing.
- Meal quick chips, roti/katori counters, meal times, notes, body weight and
  weekly body measurements, mood, past-day viewing/editing.
- **📷 Snap meal photos (up to 6 per meal):** every meal card has a Snap /
  upload button; add several photos at once or one at a time and they show
  as a thumbnail gallery, each removable individually. In your Muse copy,
  Muse identifies the dishes and portions in each photo, matches them to
  the dish database, and lets you confirm/edit quantities before saving.
  If detection fails (or in the Claude/browser copy, which has no photo
  AI), the app shows each photo and asks **"What's the dish?"** — type or
  pick it and it is logged the same way. The same dish appearing in
  several photos of one meal is counted **once** (only an explicitly
  confirmed different portion changes the servings), and air-fried veggies
  in any lunch photo auto-tick the mandatory veggies, also counted once.
  Either way each picture itself is **annotated** (its dish labels,
  portions and nutrition caption written on the image), compressed before
  storing, and each photo's separate **Send picture to buddy** button
  shares **only that annotated picture — no caption and no extra text
  beyond the image** — only when you tap it, never automatically and never
  as part of the daily accountability summary. Photos stay only in your
  own Muse sandbox / Claude account / browser, are removable anytime, and
  **auto-delete after 7 days** (your logged dishes stay). Prefer them gone
  sooner? Turn on **"Auto-clear meal photos at end of day"** in Settings
  (off by default) and previous days' photos clear automatically, or tap
  **"Clear today's photos"** anytime. Detection got a dish wrong? Just correct it (or type a dish
  that isn't in the database): Muse looks the dish up on the web, works
  out rough calories/protein/carbs/fat/fibre/glycemic load and micros for
  a typical serving, and adds it to **your personal** dish database with
  a source note — searchable next time, values editable, and never
  auto-committed to this shared repo.
- **Weekly body measurements (Analyse → Body):** Sunday-morning weight +
  tape measurements (neck, upper arm, chest, waist, hips, thigh) on a body
  diagram — tap a tape ring or row to edit, cm/inches toggle, latest vs
  previous change chips, waist-hip ratio, trend chart per site and history.
  Muse can remind you on Sunday mornings; Claude/browser show an in-app
  Sunday prompt card. Weight can be typed in manually (Body tab or Today)
  or, in Muse, synced from Apple Health only when you tap Sync (never automatically) — the source is labelled and a
  manual weight is never overwritten by a sync.
- **Live GPS activity tracking (Analyse → Activity):** pick Run, Walk or
  Cycling and start from the app — live distance, current/average pace
  (run/walk) or speed in km/h (cycling), per-km splits, GPS strength,
  rough MET-based calorie estimate (labelled) and route drawn on a plain
  canvas (no map tiles, no subscription). Per-activity GPS filtering
  thresholds (a cycling descent is kept; the same jump on a walk is
  rejected as a teleport). Pause/resume/finish, manual entry for any of
  the three, history, weekly distance per activity. Saved runs from
  before this feature migrate to type `run`. Cycling never counts as
  steps, and run/walk activities never add to your step total (no
  double-counting); manual steps/HR are never overwritten by a sync.
  Honest limits: heart rate is not live in a web app (in Muse you tap Attach to pull it
  afterwards from Apple Health - never automatic; Claude/browser use manual HR entry), and
  locking the phone may pause GPS, so keep the screen on. Your route
  stays in your own sandbox/browser and is never sent to your buddy.
- **Supplements checklist, by time of day:** Morning / Lunch / Dinner /
  Night groups (a generic example schedule ships by default — B12, D3+K2,
  omega-3 twice, magnesium — editable/deletable in Settings, nothing
  auto-ticked). Tick what you took each day — vitamin D3
  (IU), K2 MK-7 (mcg), vitamin C, collagen, omega-3 EPA/DHA, magnesium,
  B12, iron, calcium, zinc, multivitamin, whey/protein, plus your own
  custom supplements. Strengths start at typical label values and are
  editable in Settings to match your label. Supplement nutrients count
  into the same macro/micro totals as food, labelled by source
  (food vs supplement). Names and strengths are private — your buddy
  summary only shows a tick.
- **Analyse — Day / Week / Month tabs:** per-meal nutrition and insights for
  the day; completion/calorie/protein/glycemic-load charts, averages,
  patterns and best/worst days for the week; a completion heatmap calendar,
  most-logged foods, streaks and weight change for the month. **Macro and
  micro-nutrient bars** (vitamins D/K2/C/B12/B6/folate/A/E; minerals iron,
  calcium, magnesium, zinc, potassium, sodium; omega-3 EPA+DHA) vs
  RDA-ish references for an average Indian man/woman, each labelled
  food vs supplement, with "≥" partial-estimate gaps where a food's value
  is unknown rather than invented. The Day page also has a **Sources**
  view: which food or supplement contributed each macro/micro (top
  contributors with percentages, plus every logged item). Plus food-first supplement ideas,
  estimated sugar/insulin (glycemic-load) curve, and an
  **Analyse with Muse** per period (native analysis in your Muse copy;
  Analyse with Claude in the Claude artifact — no copy-paste).
- **Lab reports (dedicated Lab tab, private):** a dashboard for your lab
  reports — overview (latest report, markers recorded, flagged count, next
  test due), a marker dashboard (latest value, unit, the range commonly
  printed on lab reports, out-of-range flags, trend across reports with
  delta vs the previous value), supplements you log lined up against their
  related markers, and a suggested next panel. Add a report by manual
  marker entry (vitamin D, B12, ferritin/iron, calcium, HbA1c, lipids,
  TSH, magnesium, zinc) with an optional report photo/PDF; next-test due
  every 3/6/12 months (configurable) with a Today nudge when due; full
  history with delete. Private to you — **never sent to your buddy**, not
  in summaries or CSV — and record-keeping only, not diagnosis: your
  lab's own reference range wins, discuss results with your doctor.
  **Suggest supplements** (Lab tab, explicit tap only) asks your own Muse
  to review your markers, recent macro/micro averages and supplement log
  and research cheap, well-reviewed options on Indian retailer sites
  (HealthKart, Tata 1mg, Apollo, Amazon.in) with strength, price,
  per-day cost, rating/review count, link, rationale and cautions.
  Results are cached with the research date and refreshed on demand;
  prices are live only at research time. Informational only — check with
  your doctor/coach before buying; nothing is bought automatically.
  Claude/browser copies get a copy-paste research prompt instead.
- **Muse milestone notifications (Muse only):** your Muse can nudge you at
  the right moments — morning start, pre-lunch air-fried veggies, evening
  steps check, night wrap-up, weekly/monthly analysis — only when relevant,
  and celebrate streaks and milestones. Toggle in Settings. Claude/browser
  copies show milestones in-app only (artifacts can't proactively notify).
- **Send & export:** WhatsApp summary to your buddy, email summary (daily and
  weekly), copy summary, Analyse with Muse, CSV (Excel) export, JSON
  backup export/import, clear day, erase all data. **Body measurements and
  weight are included in the buddy summary only if you tick the checkbox**
  next to the preview — off by default, your call every time. Run, Walk
  and Cycling each have their own separate checkbox (distance/time and
  pace or speed only, never route), all off by default.

Nutrition figures are rough estimates for a typical serving — tracking aids,
not medical advice. Glycemic-load/insulin curves are food-based estimates, not
measurements.

## Put it on your Home Screen

One tap from your phone's Home Screen to today's checklist:

**Muse (iPhone):** add a Muse **Space widget**.

1. Long-press an empty spot on the Home Screen, tap **Edit**, then
   **Add Widget**.
2. Search for **Muse** and add the **Space** widget.
3. Long-press the widget, tap **Edit Widget**, and pick
   **Daily Accountability Tracker**.

The widget shows today at a glance — progress %, goals done out of 9,
streak, next item and steps vs goal — and tapping it opens the tracker in
Muse. **Android:** long-press the home screen → **Widgets** → **Muse** →
add the Space widget and pick the tracker the same way.

**Claude:** open your artifact link in the browser, tap **Share** →
**Add to Home Screen**. That pins a shortcut icon; tapping it opens the
tracker. (Claude has no live widget, so the icon is a shortcut rather than
a glanceable summary.)

## Repo layout

| Path | What it is |
| --- | --- |
| `index.html`, `styles.css`, `app.js` (thin entry) and modular MVC sources under `src/` (models/services/views/controllers/interfaces) | The app. No build step; runs as-is in a browser, as a Claude artifact, and as the reference implementation for a Muse space. `app.js` contains the storage adapter (Claude storage → browser storage → in-memory). |
| `SPEC.md` | Platform-neutral product spec: scoring, meals, dashboard maths, summary/export formats, privacy rules. Both onboarding flows build from this. |
| `ONBOARDING-MUSE.md` | Instructions for a Muse agent + the exact prompt a user pastes. |
| `ONBOARDING-CLAUDE.md` | Instructions for Claude + the exact prompt a user pastes. |
| `AGENTS.md` | Pointer file for any coding agent opening this repo. |
| `tools/build-claude-artifact.py` | Inlines CSS/JS/dishes into one self-contained `dist/claude-artifact.html` for publishing as a Claude artifact. |

## Updating

1. In your fork, pull the latest changes from the upstream repo
   (**Sync fork** on GitHub, or `git pull upstream main`).
2. Ask your assistant to re-sync your copy, e.g. in Muse: *"My tracker repo
   has updates — follow the update section of ONBOARDING-MUSE.md and apply
   them without losing my data."* In Claude, republish the artifact from the
   updated files (see ONBOARDING-CLAUDE.md).
3. Your data is stored separately from the code, so updates never wipe your
   history. Export a JSON backup first if you want belt and braces.

## Local preview

Any static file server works, e.g. `python3 -m http.server 8000`, then open
`http://localhost:8000/`. Data is kept in that browser's local storage.

## Licence

MIT - see [LICENSE](LICENSE). Fork it, build your own copy in Muse or
Claude, and make it yours.

## Author

Built by [Sachin Kumar](https://www.linkedin.com/in/sachin-kumar-qcom) - connect on LinkedIn.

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
   bloodwork.js  photos.js (meal-photo list/migration/retention)
   activities.js (run/walk/cycling model)          summary.js  (SummaryChannel)
                         health.js   (HealthProvider hooks)
        src/controllers/            src/interfaces/
        settings.js                 contracts.js (JSDoc typedefs +
        run.js   (GPS activities)           runtime shape checks)
        body.js  (measurements)
        photo.js  (multi-photo gallery, annotate/share, detection-fail flow)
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

## Manual-only Apple Health sync (2026-12-24)
Sync is per-metric and MANUAL only - never bulk and never automatic.
No sync on app open, on return to foreground, on an interval/timer,
in the background, on a schedule, or when an activity finishes.
The only trigger is an explicit user tap on that card's Sync / Attach
button (battery: the tracker must not take juice in the background). Steps card syncs
`step_count` for today (yesterday max); Weight card syncs latest
`body_mass` with <=30-day lookback; workout/HR syncs only when the user taps Attach
on a finished run/walk/cycling activity. Long lookbacks (180d) caused incomplete coverage and
huge device backfills. Per-metric last-sync cache: skip if <15 min old
unless forced. Completion updates only that card in place - no full app
refresh/reload; tab, scroll and form state are preserved. Per-card
spinner, last-synced time and inline error. Manual entries never
overwritten. See `src/services/health.js`.
