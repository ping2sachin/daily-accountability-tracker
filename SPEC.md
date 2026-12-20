# Daily Accountability Tracker — product spec

Platform-neutral specification. The reference implementation is `index.html` +
`styles.css` + `app.js` + `dishes.js` in this repo. A Muse space or a Claude
artifact built from this spec must match the behaviour below; where a platform
offers a native capability (Muse: Apple Health sync and sandbox database;
Claude: artifact persistent storage and in-artifact AI analysis), use it
without changing the user-visible rules.

## Privacy rules (non-negotiable)

- No backend, no third-party database, no login, no API keys, no analytics.
- All private data — daily entries, body measurements, coach WhatsApp number
  and email, goals, custom dishes — is stored only in the individual user's
  own Claude account, Muse sandbox, or browser.
- No personal data or personal defaults are baked into code or shared
  copies. Coach details and goals start blank/default for every new user.
- Data leaves the sandbox only when the user explicitly sends a summary
  (WhatsApp/email), copies text, or downloads an export.
- Nutrition and glycemic-load figures are rough estimates, labelled as such;
  never present them as medical measurements or advice.

## Daily checklist

Grouped in the order the day happens: **Morning** (hot water, jeera water,
breakfast) → **Meals** (air-fried veggies, lunch, optional snacks, dinner) →
**Movement** (steps, optional workout/breaks) → **Health extras** (optional,
collapsed) → **Night** (night detox, meditation, yoga nidra, soaked nuts).
Today-first home: progress ring + percentage, "x of 9 goals done", streak and
week score, 7-day strip, date picker (past days editable, future days not
allowed), large one-tap tick targets, bottom tab bar on mobile
(Today / Dashboard / Send / Settings).

### Required items (9) and scoring

Percentage = sum of the 9 item scores ÷ 9 × 100, rounded. Partial credit
counts everywhere (progress, streak, week score, summaries). Marks:
✅ score = 1, ⚠️ 0 < score < 1, ❌ score = 0.

| Item | Score |
| --- | --- |
| Hot water | glasses ÷ goal (default 2), capped at 1. Counter with +/−. |
| Jeera water | 1 if ticked, else 0 |
| Breakfast | 1 if any chip or dish logged, else 0 |
| Lunch | **0.5 for air-fried veggies (mandatory before lunch) + 0.5 for a lunch main.** Either alone = 0.5 ⚠️; neither = 0; both = 1. A "main" is a lunch chip other than Protein shake / Sautéed vegetables, a logged dish other than Air fried vegetables / Sautéed vegetables, or rotis > 0. Sides alone never complete lunch. |
| Dinner | 1 if any chip or dish logged, else 0 |
| Steps | steps ÷ goal (default 5,000), capped at 1. Manual entry plus +500/+1,000/+2,000 quick-add; Apple Health auto-fill in Muse. |
| Night detox | 1 if ticked |
| Meditation | 1 if ticked |
| Yoga Nidra | 1 if ticked |

A day counts toward the **streak** at ≥ 80%. **Week score** is the average
percentage over logged days in the last 7 days (today in progress doesn't
break a streak).

### Optional items (never affect the percentage)

Midday snack, evening snack, workout, calf raises, eye-blinking breaks,
supplements, handful of soaked nuts, neuro mints, body measurements, mood.
Skipped optional items read "(optional)" in summaries, not ❌.

- **Workout:** multi-select chips — Running (1K/2K/3K buttons or custom km),
  Functional training, Strength training, Burpees (counter in steps of 5 plus
  exact entry) — plus a notes field.
- **Calf raises / eye-blinking breaks:** counters toward a shared daily
  target (default 10 rounds); partial shows ⚠️ with "x/target".
- **Neuro mints:** counter for macro/micro tracking only (per mint ≈ 6.5 kcal,
  0.17 g protein, 1.37 g carbs, 0.04 g fat, 40 mg caffeine, 0.7 mg B6,
  2.2 mcg B12). Counted in dashboard totals and CSV; **never** in
  WhatsApp/email summaries or AI-analysis text. Show a follow-the-label note.
- **Body:** weight (kg), waist/hips/chest/arms/thighs (cm), carried forward
  from the most recent earlier entry so they are not blank each day; clearing
  a day keeps body values. Mood: four faces, optional, not carried forward.

## Meals

Five meals with default times: Breakfast 08:00, Midday snack 11:00 (optional),
Lunch 13:30, Evening snack 17:00 (optional), Dinner 20:00. Times are editable
and drive the glycemic-load curve.

Each meal has: dish search (prominent, first), logged dishes with 0.5-serving
+/− steppers, quick-add chips, recent-foods shortcuts (up to 6, same-meal
first), and an expander for time, roti counter (0.5 steps), chutney/sabzi
katori counter (0.5 steps) and notes.

Quick chips:
- Breakfast: Oats porridge, Oats upma, Cut fruits, Coffee / tea with
  Sugarfree Gold, Protein shake
- Midday snack: Fruit, Buttermilk, Roasted chana, Coffee / tea with
  Sugarfree Gold, Protein shake
- Lunch: Sautéed vegetables, Jowar roti + coconut chutney, Jowar roti +
  sabzi, Curd rice (sautéed), Protein shake
- Evening snack: Sprouts, Roasted makhana, Coffee / tea with Sugarfree Gold,
  Protein shake
- Dinner: Akki roti + coconut chutney, Akki roti + sabzi, Tomato soup,
  Protein shake

Chips map to dish-database entries for nutrition (e.g. jowar/akki roti chips
count the chutney/sabzi; the roti counter adds the roti itself — jowar at
lunch, akki at dinner, wheat elsewhere; katoris count as coconut chutney).
Air-fried veggies ticked counts one serving of "Air fried vegetables" in
lunch nutrition, without double-counting if that dish is also logged manually.

## Dish database

700+ built-in dishes (726 in the reference implementation): North/South
Indian, Karnataka, Maharashtrian, Gujarati, Punjabi, Bengali, Kerala,
Andhra/Telangana, chaat/street food, namkeen, sweets, fruits, nuts/seeds,
dairy, eggs, chicken/meat/fish/seafood, continental, Chinese/Asian,
salads/soups, beverages, millets/health foods, protein foods.

Each dish: name, typical serving, kcal, protein g, carbs g, fat g, fibre g,
glycemic load, category (veg, dal, grain, dairy, egg, meat, fruit, nut,
snack, sweet, drink), optional aliases. Micros (iron, calcium, vitamin C,
B12, B6, caffeine) are estimated per category, with named caffeine values for
coffee/tea drinks. All values are rough typical-serving estimates.

Search: accent-insensitive, partial-word, alias- and synonym-aware
(upma ↔ uppittu ↔ poha/avalakki, cheela ↔ chilla, roti ↔ rotti, badam ↔
almond, beeda ↔ paan, "south" lists South Indian dishes), ranked
exact > starts-with > word > substring > alias, up to 25 results. Searching
"oats" must return the full oats range (upma, porridge, khichdi, dosa, idli,
smoothie ± peanut butter, paddu, masala oats…); "upma"/"uppittu" must return
all upma varieties.

**Add your own dish:** every meal search ends with an add-your-own option
(also the only result when nothing matches). Fields: name, serving, kcal,
protein, carbs, optional fat/fibre; glycemic load estimated from carbs.
Custom dishes are saved in the user's settings, searchable in every meal
thereafter (marked as theirs), included in backups, listed and deletable in
Settings, capped (200) and sanitized on load/import.

## Dashboard

For the selected day, with stat cards (goals %, kcal, protein, glycemic load):

- **Today vs reference** bars: calories, protein, carbs, fat, fibre, iron,
  calcium, vitamin C, B12, B6, caffeine (inverted: over the guide is bad).
  References — average Indian man: 2100 kcal, 60 g protein, 300 g carbs,
  65 g fat, 30 g fibre, 19 mg iron, 1000 mg calcium, 80 mg vit C, 2.2 mcg
  B12, 1.9 mg B6, 400 mg caffeine, GL guide ~100/day. Average Indian woman:
  1700 kcal, 55 g protein, 240 g carbs, 55 g fat, 25 g fibre, 29 mg iron,
  1000 mg calcium, 65 mg vit C, 2.2 mcg B12, 1.9 mg B6, 400 mg caffeine,
  GL guide ~80/day. Macro split (carbs/protein/fat % of kcal) shown.
- **Estimated sugar/insulin curve:** 06:00–24:00, each meal adds a rise
  peaking ~50 minutes after its time, height from meal glycemic load,
  overlapping meals stack; low/medium/high bands scaled by the reference.
  Labelled as a food-based estimate, not measured insulin/blood sugar.
- **Daily glycemic load, last 7 days:** bars vs the reference limit line.
- **Macros per meal** and **micros per meal** tables with day totals.
- **Weekly average** over the 7 days ending on the selected day, counting
  only days with logged food, plus a day-by-day table; note that unlogged
  meals count as not eaten.
- **Supplement ideas (food first):** needs ≥ 3 logged days; lists nutrients
  averaging under 75% of reference with food tips and "discuss with your
  doctor" framing, iron-testing caution, vitamin D/omega-3 note. No doses.
- **Weight trend** with target-weight line; **last 7 days** list with
  items done, percentage and weight.

Per-meal glycemic-load rating: low < 10, medium < 20, high ≥ 20 (scaled by
reference limit ÷ 100).

## Summaries and exports

**WhatsApp/email daily summary** (plain text, in this order): title with date;
hot water `x/goal glasses` + mark; jeera water; breakfast; midday snack
(optional); **air-fried veggies line** (`had ✅` / `not had ❌`) immediately
before lunch; lunch; evening snack (optional); dinner; workout (optional);
calf raises and eye-blinking `x/target times`; supplements; steps; soaked
nuts; night detox; meditation; yoga nidra; weight/waist if present; mood if
present; estimated kcal/protein/glycemic load if food logged; final line
`Done: x/9 items, y% overall`. Neuro mints never appear. WhatsApp sends via
`wa.me/<coach number>` (10-digit numbers get country code 91 prefixed; blank
number opens the contact picker). Email uses `mailto:` to the coach email
with daily + weekly summary in the body.

**Weekly summary:** the last 7 logged days' summaries plus streak and week
score. **Copy for AI analysis:** a prompt asking for what went well, what was
low, likely sugar/insulin peaks and causes, and 3–4 practical Indian-food
fixes, with the summary, meal times and estimated totals attached, and the
rough-estimate caveat.

**CSV export** (Excel-compatible, UTF-8 BOM): one row per logged day — date,
completion %, items done, hot water, jeera, per-meal text/kcal/protein,
air-fried veggies, sautéed vegetables, rotis (lunch/dinner), steps, workout,
running km, burpees, calf/eye rounds, supplements, soaked nuts, neuro mints,
night detox, meditation, yoga nidra, body measurements, mood, and day totals
(kcal, protein, carbs, fat, fibre, iron, calcium, vit C, B12, B6, caffeine,
estimated glycemic load).

**JSON backup:** `{ version, settings, entries }` export/import. Import
sanitizes everything (settings first so custom dishes resolve), never trusts
raw JSON, and merges by date. **Clear day** keeps body measurements.
**Erase all** deletes entries and settings after confirmation.

## Settings

Coach WhatsApp number, coach/summary email, steps goal (default 5,000), hot
water goal (default 2 glasses), work-hour breaks target (default 10), target
weight, nutrient reference (average Indian man/woman), custom-dish list with
delete, data erase. All settings start blank/default for every new user and
persist through the platform storage adapter.

## Storage adapter contract

The app code is platform-neutral except for one adapter with async
`get(key)`, `set(key, value)`, `delete(key)` over string values, storing one
JSON blob (`{ version, settings, entries }`) under a single key:

1. **Claude:** `window.storage` with `shared=false` (private per user).
2. **Muse:** the space's sandbox database (fullstack) — same blob shape or
   equivalent tables, plus Apple Health steps/weight auto-fill with source/
   date shown, manual entry always available, manual edits never silently
   overwritten.
3. **Browser fallback:** `localStorage`; in-memory as last resort.

Legacy data (old sautéed-vegetables lunch gate, earlier local-storage key)
must migrate without losing completion credit. Loaded/imported data is always
sanitized into the expected shape before use.
