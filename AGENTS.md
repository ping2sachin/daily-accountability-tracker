# AGENTS.md

Pointer file for any coding agent opening this repository.

- Start with `README.md` (what this is, fork-and-onboard model, privacy
  model, MVC architecture), then `SPEC.md` (authoritative product
  behaviour), then the reference implementation: `index.html`,
  `styles.css`, `app.js` (thin entry) and `src/` modules.
- Architecture: modular MVC, no build step. `src/models/` (state, day,
  constants, 732-dish database, supplements catalogue, blood work,
  activities — run/walk/cycling types, GPS thresholds, MET calories),
  `src/services/` (scoring, nutrition with food-vs-supplement split,
  summary, storage adapter, health hooks, dish repository),
  `src/views/` (today, dashboard, analyse), `src/controllers/`
  (settings, run (GPS activities), body, photo, bloodwork), `src/interfaces/contracts.js`
  (StorageAdapter, DishRepository, HealthProvider, SummaryChannel,
  PhotoHost hooks). Composition root is `src/main.js`; cross-module calls
  go through its `ctx` bag.
- Building for **Muse**? Follow `ONBOARDING-MUSE.md`.
  Building for **Claude**? Follow `ONBOARDING-CLAUDE.md`.
- **No backend rule:** no third-party backend or database service, no login, no API
  keys, no analytics. Data lives only in each user's own Claude account, Muse
  sandbox, or browser, via the storage adapter in `src/services/storage.js`.
- **No personal data rule:** no real names, phone numbers, emails, links or
  entries in code, docs or defaults. Buddy details and goals start blank.
- Keep the dish database, scoring (9 required items, partial credit,
  mandatory air-fried veggies before lunch) and summary/export formats
  consistent across the Claude and Muse targets; change SPEC.md and the
  reference code together.
- Nutrition/glycemic figures are rough estimates — always labelled, never
  medical advice. Unknown micros are gaps (partial "≥" totals), never
  invented. Buddy photo share = annotated image only, no extra text,
  per photo on explicit tap, never in the daily summary. Meal photos:
  `meal.photos[]` (max 6/meal, `src/models/photos.js`; legacy single-photo
  shapes migrate on load), compressed before storing, same dish across
  photos of one meal counted once, 7-day auto-delete + optional
  end-of-day auto-clear.
  Lab reports (top-level Lab tab) and supplement names/strengths never
  enter buddy summaries or CSV; markers go to the user's own Muse only
  on an explicit Suggest supplements tap (dated cache, informational
  only, no diagnosis/prescription/auto-buy).
- Apple Health sync is MANUAL ONLY: explicit Sync/Attach tap only.
  Never sync on app open, foreground return, interval/timer, background,
  schedule, or activity finish (battery). Do not re-add auto-refresh.
- Tests: `node tests/smoke.test.mjs`. Single-file Claude build:
  `python3 tools/build-claude-artifact.py` (output in `dist/`, gitignored).
