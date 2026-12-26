# Onboarding this tracker into Claude

This file is written for **Claude** (and for the user setting it up). The app
runs as a Claude artifact: one published copy, and every person who opens it
gets their own private data in their own Claude account. No backend, no
login, no API keys.

## The prompt the user pastes

> I forked the Daily Accountability Tracker repo on GitHub:
> `https://github.com/<their-username>/daily-accountability-tracker`
> (upstream: `https://github.com/ping2sachin/daily-accountability-tracker`).
> Please read `ONBOARDING-CLAUDE.md`, `README.md` and `SPEC.md` in that repo
> and create this tracker as an artifact for me, following those
> instructions. My data must stay private to my Claude account.

If Claude cannot fetch the repo directly, the user can upload/paste the repo
files (`index.html`, `styles.css`, `app.js`, `src/**`, `SPEC.md`) into the
chat instead — the result must be the same.

## Steps for Claude

1. **Read the repo:** `README.md`, `SPEC.md`, this file, and the reference
   implementation `index.html`, `styles.css`, `app.js`, `src/**`. SPEC.md
   is authoritative for behaviour; the code is the reference for layout,
   scoring, dish data and summary formats.
2. **Build one self-contained artifact.** Either:
   - run `python3 tools/build-claude-artifact.py` in the repo and use the
     generated `dist/claude-artifact.html` (CSS, dish database and app JS
     inlined, no external local references), or
   - bundle the `src/` MVC modules in dependency order (strip imports/exports)
     and inline with `styles.css` into `index.html` - or just run
     `python3 tools/build-claude-artifact.py`
     yourself, keeping the
     code otherwise unchanged.
   Do not add CDNs, frameworks, backends or login. The reference code already
   contains the storage adapter and first-run welcome.
3. **Storage — per-user private.** The adapter uses Claude artifact
   persistent storage first: `window.storage.get/set/delete` with
   `shared=false`, so each user's entries, settings and custom dishes are
   private to their own Claude account and never visible to the artifact
   owner or other viewers. Keep that exactly; never use `shared=true` for
   tracker data. Browser `localStorage` is only the fallback outside Claude.
4. **Keep every feature** from SPEC.md: 9 required items with partial credit,
   mandatory air-fried veggies before lunch, optional items excluded from
   the percentage, 700+ dish database with alias-aware search and
   add-your-own-dish, Analyse Day/Week/Month/Body/Activity tabs plus the dedicated Lab reports tab (Body = weekly
   weight/tape measurements with body diagram, cm/inches toggle, trends;
   weight is manual entry in Claude/browser copies — no Apple HealthKit
   access — labelled "manual"; Muse copies may sync it from HealthKit only on an explicit Sync tap, never automatically),
   day insights and
   per-meal table, week charts/averages/patterns, month heatmap calendar
   and most-logged foods) with glycemic-load curve,
   WhatsApp/email summaries (measurements/weight included **only if the
   user ticks the consent checkbox** by the preview, default off),
   CSV/JSON export-import, settings starting
   blank/default. No personal data, phone numbers or links baked in.
   **Meal photo flow (generic; AI detection is Muse-exclusive):** every
   meal card keeps the "📷 Snap / upload meal photo" button from the
   reference code, with **up to 6 photos per meal** in a thumbnail gallery
   (each removable individually). In the Claude artifact (and plain
   browser) there is no photo AI, so the flow is the **detection-fail
   path** per photo: snap/upload one or several photos, the app shows each
   and asks **"What's the dish?"**, the user picks/types the dish, it is
   logged once (the same dish across photos of one meal is deduped;
   air-fried veggies in any lunch photo auto-tick the mandatory veggies,
   counted once), each picture is compressed and annotated on a canvas
   (labels, portions, nutrition caption on the image), and each photo's
   separate **Send picture to buddy** button shares **only that annotated
   image — no caption or extra text** (Web Share API, download-and-attach
   fallback), never as part of the daily summary. The compressed annotated
   images are stored with the meal (`meal.photos[]`; legacy single-photo
   data migrates into the list) in the user's own Claude/browser storage,
   auto-delete after 7 days, and honour the Settings **"Auto-clear meal
   photos at end of day"** toggle (default off) plus **"Clear today's
   photos"** — logged dishes always stay. A dish missing
   from the database is added only as a **manual custom dish with
   user-entered values** — do not claim web research or auto-calculated
   nutrition for new dishes on this target (that learning loop is
   Muse-only; corrections are still recorded locally).
   **Supplements + micros + blood work are generic and included here:**
   daily supplements checklist grouped Morning/Lunch/Dinner/Night
   (generic example schedule, editable; typical strengths, custom
   addable; per-dose nutrients count into totals labelled food vs supplement;
   names/strengths never to the buddy), macro + vitamin + mineral bars
   vs RDA-ish references with "≥" gaps for unknown micros, and the
   dedicated Lab tab (private lab dashboard: overview, marker cards vs
   commonly printed reference ranges with flags and trends, supplements
   vs markers, recent-blood-work prompt, report photo/PDF placeholder +
   manual markers, next-test due 3/6/12 months, suggested panel, history;
   never sent to the buddy, no diagnosis).
5. **Analyse with Claude (primary, Claude-native):** the Analyse buttons
   read "Analyse … with Claude" and call Claude from inside the artifact
   (e.g. `window.claude.complete` where available), sending only the period
   data SPEC.md describes, on the *viewer's* Claude usage, with the
   rough-estimate caveat, and show the result in the tracker — no
   copy-paste. Only if that capability is unavailable for a viewer does it
   fall back, honestly labelled, to copying the prompt (secondary "Copy
   prompt instead" link).
6. **Milestones are in-app only on Claude.** Claude artifacts cannot
   proactively notify the user, so streaks, milestones, Day/Week/Month
   analysis and the Sunday measurements prompt appear inside the tracker
   only (in-app Sunday check-in card when no entry in the last 7 days) — do not promise reminders or
   notifications. (The Muse target adds proactive milestone check-ins;
   the `milestoneNotifications` setting is stored but only Muse acts on
   it.) Analyse buttons inside the artifact remain the Claude-native extra.
   Live activity tracking (Run/Walk/Cycling picker; pace for run/walk,
   speed km/h for cycling, per-km splits, rough MET calorie estimate
   labelled, per-activity GPS jump thresholds) uses browser geolocation
   inside the artifact: it needs location permission, works best
   outdoors with the screen on (locking/switching may pause GPS), and
   heart rate is not live — Claude copies have no Apple Health attach,
   so HR is manual entry only. Route stays in the user's Claude storage
   and never goes in the buddy summary (each activity type only via its
   own default-off checkbox, distance/time and pace-or-speed only);
   cycling never counts as steps and activities never add to the step
   total. Verify the permission-denied state shows clear guidance and
   manual entry works for each activity type.
7. **Verify before publishing:** tick items and watch the percentage move;
   lunch main alone shows partial + "Air fried veggies - not had"; search
   "oats" finds oats upma; every meal card's 📷 Snap / upload button opens
   the photo flow and asks "What's the dish?" (no photo AI here; a custom
   dish asks the user for its values — no web-research claim), annotates
   the picture, and Send picture to buddy shares the image only;
   supplements tick into Analyse totals labelled food vs supplement;
   Analyse Day/Week/Month/Body/Activity tabs and the Lab dashboard render with
   empty states; add a custom dish, reload, find it again; summary
   preview matches SPEC.md order; **measurement consent checkbox unticked
   (default) = no measurement/weight values in the summary, ticked = latest
   measurements + change vs previous appear**; Analyse with Claude returns
   a result in-artifact (or the labelled copy fallback); settings persist
   across reload.

## Sharing settings (owner)

- Publish/share the artifact so **anyone with the link** can open it, or
  invite people by email.
- Set general access so viewers can *use* the tracker and save their own
  private data (Viewer/Contributor as Claude's sharing model requires for
  per-user storage) — but **never invite anyone as Editor or Owner**. Only
  the owner edits and republishes the app.
- Tell users: sign in with their own (free) Claude account, open the link,
  Add to Home Screen on iPhone, enter their buddy's WhatsApp number once in
  Settings, tick the day, tap Send each evening. Their data is theirs alone;
  the owner cannot see it.
- **Hand-over must include Home Screen setup:** open the artifact link in
  the phone browser → **Share** → **Add to Home Screen** (iPhone; on
  Android, browser menu → **Add to Home screen**). That pins a shortcut
  icon that opens the tracker in one tap. Note it is a shortcut, not a
  live widget — Claude artifacts have no glanceable widget view (the Muse
  target does, via its Space widget).
- Updates are automatic for viewers once the owner republishes: everyone
  gets the new version next time they open it, with their data intact.

## Applying updates later

1. In the fork, sync the latest upstream changes (**Sync fork** on GitHub).
2. Ask Claude to rebuild the artifact from the updated repo files (or rerun
   `tools/build-claude-artifact.py` and republish the single file), keeping
   the same storage key and data shape so existing users' history carries
   over. Migrate legacy shapes per SPEC.md instead of dropping them.
3. Re-run the verification checklist, republish, and tell users what changed.

## Rules

- The repo is the source of truth; SPEC.md wins over guesswork.
- No third-party backend or database service, ever. No login screens, no asking
  users for passwords/tokens/keys, no API key in the artifact.
- Keep scoring, summary formats and the dish database consistent with the
  Muse target.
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
