# AGENTS.md

Pointer file for any coding agent opening this repository.

- Start with `README.md` (what this is, fork-and-onboard model, privacy
  model), then `SPEC.md` (authoritative product behaviour), then the
  reference implementation: `index.html`, `styles.css`, `app.js`, `run.js`,
  `body.js`, `dishes.js`.
- Building for **Muse**? Follow `ONBOARDING-MUSE.md`.
  Building for **Claude**? Follow `ONBOARDING-CLAUDE.md`.
- **No backend rule:** no third-party backend or database service, no login, no API
  keys, no analytics. Data lives only in each user's own Claude account, Muse
  sandbox, or browser, via the storage adapter in `app.js` / SPEC.md.
- **No personal data rule:** no real names, phone numbers, emails, links or
  entries in code, docs or defaults. Buddy details and goals start blank.
- Keep the dish database, scoring (9 required items, partial credit,
  mandatory air-fried veggies before lunch) and summary/export formats
  consistent across the Claude and Muse targets; change SPEC.md and the
  reference code together.
- Nutrition/glycemic figures are rough estimates — always labelled, never
  medical advice.
- Single-file Claude build: `python3 tools/build-claude-artifact.py`
  (output in `dist/`, gitignored).
