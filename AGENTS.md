# AGENTS.md

Pointer file for any coding agent opening this repository.

- Start with `README.md` (what this is, fork-and-onboard model, privacy
  model, MVC architecture), then `SPEC.md` (authoritative product
  behaviour), then the reference implementation: `index.html`,
  `styles.css`, `app.js` (thin entry) and `src/` modules.
- Architecture: modular MVC, no build step. `src/models/` (state, day,
  constants, 726-dish database), `src/services/` (scoring, nutrition,
  summary, storage adapter, health hooks, dish repository),
  `src/views/` (today, dashboard, analyse), `src/controllers/`
  (settings, run, body), `src/interfaces/contracts.js` (StorageAdapter,
  DishRepository, HealthProvider, SummaryChannel). Composition root is
  `src/main.js`; cross-module calls go through its `ctx` bag.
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
  medical advice.
- Tests: `node tests/smoke.test.mjs`. Single-file Claude build:
  `python3 tools/build-claude-artifact.py` (output in `dist/`, gitignored).
