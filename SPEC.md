# Daily Accountability Tracker — product spec

Platform-neutral specification. The reference implementation is `index.html` +
`styles.css` + `app.js` entry + `src/` MVC modules in this repo
(run tracking and body measurements are separate modules so no single JS
file is too large to check in or paste as an artifact). A Muse space or a Claude
artifact built from this spec must match the behaviour below; where a platform
offers a native capability (Muse: Apple Health sync, sandbox database and
the Muse-exclusive meal photo snap; Claude: artifact persistent storage and
in-artifact AI analysis), use it
without changing the user-visible rules.

## Privacy rules (non-negotiable)

- No backend, no third-party database, no login, no API keys, no analytics.
- All private data — daily entries, body measurements, buddy WhatsApp number
  and email, goals, custom dishes, supplement names/strengths/log, dish
  corrections and **blood-work reports** — is stored only in the individual
  user's own Claude account, Muse sandbox, or browser. **Blood work is
  never included in the buddy summary, photo shares or any message to the
  buddy** (it is in the user's own JSON backup only). Supplement names and
  strengths likewise stay private: the buddy summary shows only a
  supplements tick.
- No personal data or personal defaults are baked into code or shared
  copies. Buddy details and goals start blank/default for every new user.
- Data leaves the sandbox only when the user explicitly sends a summary
  (WhatsApp/email), copies text, or downloads an export. **Body
  measurements/weight are included in the WhatsApp/email buddy summary only
  if the user has ticked the explicit consent checkbox** (Send tab, mirrored
  in Settings; `settings.includeMeasurementsInSummary`, **default OFF**).
  Unticked = no measurement or weight values anywhere in the summary.
- Nutrition and glycemic-load figures are rough estimates, labelled as such;
  never present them as medical measurements or advice.
- **Meal photos (see below; AI detection is Muse-exclusive)** — up to
  **6 photos per meal** — are stored only in the individual user's own
  Muse sandbox, Claude account or browser (compressed annotated images;
  never a third-party service) and are **auto-deleted after 7 days**
  (the logged dishes/nutrition remain). Users who want a shorter leash can
  turn on **"Auto-clear meal photos at end of day"** (Settings toggle,
  **default OFF**): previous days' photos are then deleted automatically
  on app open / when a new day starts, and a **"Clear today's photos"**
  button (Settings) removes the current day's photos on demand — logged
  dishes always remain either way. A photo is never auto-sent, never
  included in the daily accountability summary/export, and is shared only
  when the user explicitly taps that photo's own separate **Send picture
  to buddy** button. The user can also remove any saved meal photo at any
  time.

## Daily checklist

Grouped in the order the day happens: **Morning** (hot water, jeera water,
breakfast, midday snack - optional, visible) → **Meals** (air-fried veggies,
lunch, evening snack - optional, visible, dinner) →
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
| Steps | steps ÷ goal (default 5,000), capped at 1. Manual entry plus +500/+1,000/+2,000 quick-add; Apple Health tap-to-sync in Muse (manual only, never automatic). |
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
  Walking, Cycling, Functional training, Strength training, Burpees
  (counter in steps of 5 plus exact entry) — plus a notes field. Saved
  GPS/manual activities mirror into the running/walking/cycling chips and
  km fields; they never write the step count (cycling is not steps, and
  walk/run steps must not double-count against the phone step total).
- **Calf raises / eye-blinking breaks:** counters toward a shared daily
  target (default 10 rounds); partial shows ⚠️ with "x/target".
- **Neuro mints:** counter for macro/micro tracking only (per mint ≈ 6.5 kcal,
  0.17 g protein, 1.37 g carbs, 0.04 g fat, 40 mg caffeine, 0.7 mg B6,
  2.2 mcg B12). Counted in dashboard totals and CSV; **never** in
  WhatsApp/email summaries or AI-analysis text. Show a follow-the-label note.
- **Supplements:** daily checklist (see *Supplements* below) — tick what was
  taken, with servings; nutrients count into Analyse totals labelled by
  source (food vs supplement). Optional, never affects the percentage.
- **Body:** weekly weight + tape measurements — see *Body measurements*
  below. Today shows the latest entry and a Sunday prompt. Mood: four
  faces, optional, not carried forward.

## Meals

Five meals with default times: Breakfast 08:00, Midday snack 11:00 (optional),
Lunch 13:30, Evening snack 17:00 (optional), Dinner 20:00. Times are editable
and drive the glycemic-load curve. Both snack cards are always visible in
chronological order between meals (midday between breakfast and lunch,
evening between lunch and dinner), labelled optional - never hidden in a
collapsed group.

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

## Meal photo snap

> AI dish detection is Muse-exclusive; the photo,
> annotation and buddy-share flow itself is generic (reference/Claude/browser
> builds ask "What's the dish?" instead). **The annotated picture is the
> whole message:** sharing to the buddy sends ONLY the annotated image —
> no caption, no extra text or info beyond what is written on the picture.

Every meal card (Breakfast, Midday snack, Lunch, Evening snack, Dinner)
shows a "📷 Snap / upload meal photo" button ("📷 Add another photo
(n/6)" once photos exist). **Each meal can hold up to 6 photos**: the user
can snap/upload several at once or add them one at a time; they render as
a thumbnail gallery on the meal card, each with its own annotation, its
own **Send picture to buddy** button and its own **Remove photo** button
(removing a photo never removes logged dishes). Detection/confirmation
runs **per photo**, in order. What it does depends on the target:

- **Muse copy (the real feature):** tapping it lets the user snap a photo
  with the phone camera or upload an existing photo for that meal. Muse's
  vision identifies the dishes and estimates portions, matches each item to
  the dish database (aliases included; unmatched items become suggested
  custom dishes), and presents the result for review. **Nothing is saved
  until the user confirms** — they can edit dishes, quantities/servings,
  add missed items and remove wrong ones first. Confirmed items are logged
  as ordinary meal dishes, so scoring, nutrition, Analyse and summaries
  treat them exactly like manually logged food. Identified dishes, portions
  and all nutrition/glycemic figures are **rough estimates**, labelled as
  such; low-confidence identifications are flagged for the user to check
  rather than silently logged. **Detection-fail flow (all targets):** if
  identification fails or is unavailable (blurry photo, no food recognised,
  vision unavailable, or the Claude/browser build), show the photo and
  prompt **"What's the dish?"** — the user types/picks the dish (search
  suggestions; an unknown dish goes through add-your-own-dish), then the
  dish is logged and the picture is annotated exactly as after a successful
  detection. Never invent dishes.
  **Checklist isolation + veggies:** logging a meal from a photo adds
  dishes to that meal only and never ticks any other checklist item, with
  one deliberate exception: an "Air fried vegetables" item detected or
  picked in **any lunch photo auto-ticks the mandatory-before-lunch
  veggies** (the 0.5 lunch credit) and is annotated on that photo, but it
  is **not also logged as a lunch dish**, so its calories/macros/micros
  count **exactly once** via the tick. A manual tick plus any number of
  lunch photos, in either order, still counts once (lunch = 0.5 veggies +
  0.5 main). The same isolation applies to every other meal photo (e.g. a
  breakfast photo never ticks jeera water or air-fried veggies).
  **Dedupe across photos:** the same canonical dish seen in several
  photos of the same meal is logged **once** — a repeat detection/pick of
  a dish already in the meal (from an earlier photo or manual entry) is
  skipped and flagged "already logged — counted once", never added again.
  Only when the user **explicitly confirms a different portion/servings**
  does the logged amount change, and that sets the meal total for the
  dish rather than adding on top, so re-confirming the same portion never
  double-counts. Every correction/entry fires the
  **dish-correction learning hook** (`settings.dishCorrections` locally;
  `window.__trackerDishCorrection` host hook in Muse) so the personal dish
  database learns from it. After confirmation, Muse
  also creates a nicely **annotated meal image per photo**: that photo
  with its own clear dish labels, confirmed portions/servings and a
  compact nutrition caption (estimated kcal/protein/carbs/fat/fibre/
  glycemic load for that photo's dishes, labelled as rough estimates),
  designed to be readable when shared. The user can preview each annotated
  image in the meal's gallery, edit the underlying dishes/quantities
  (which regenerates the annotation), remove individual photos, and
  choose whether to share the annotated image or the original photo.
  **Each photo** gets its own separate **Send picture to buddy** button.
  Tapping it opens the native share sheet / WhatsApp with that photo's
  annotated picture ONLY —
  **no caption and no extra text/info beyond the annotated image itself**
  (the share payload is `{ files: [annotatedImage] }`, nothing else). This is
  **separate from the daily accountability summary**: it sends just that
  one picture, only on that explicit per-photo tap, never automatically,
  and never as part of the daily WhatsApp/email summary. (The platform
  share sheet may append its own line, e.g. Muse's "Made with the Muse
  app"; the app itself adds no text.)
  **Dish-correction learning (Muse):** if the photo detection gets a dish
  wrong and the user corrects it — or the user enters a dish that is not in
  the database at all — Muse must make sense of the corrected/new dish
  itself rather than asking the user for numbers: research the dish on the
  web (what it is, typical ingredients and preparation, typical serving
  size), calculate rough kcal, protein, carbs, fat, fibre, glycemic load
  and micros for that serving, and add it to the **user's personal dish
  database** as a custom dish, with a short source note (where the
  ingredients/serving basis came from) stored with it. From then on the
  dish is searchable in every meal like any built-in dish (marked as the
  user's own), and the meal's annotation, nutrition totals, Analyse and
  summaries update to use the corrected dish and its values. All
  researched/calculated figures are **rough estimates**, labelled as such;
  the user can edit any value (name, serving, kcal/macros) afterwards, and
  their edited values win. If web research is unavailable or the dish
  cannot be identified confidently, say so plainly and fall back to the
  manual add-your-own-dish form — never invent confident numbers. Learned
  dishes live only in that user's personal database/sandbox (included in
  their own backups/exports); they are **not** auto-committed to the
  shared GitHub repo or anyone else's copy — contributing a dish upstream
  is a separate, explicit user choice.
- **Claude artifact / plain browser (reference implementation):** photo AI
  detection is **not** implemented there, but the rest of the flow is real:
  snap/upload one or several photos, the app shows each and asks
  **"What's the dish?"**, the user picks/types the dish (unknown dishes
  are added manually with their own values — no web research or
  auto-calculated nutrition is claimed on this target), the dish is logged
  once, each picture is compressed and annotated on a canvas (dish labels,
  portions, nutrition caption on the image), and each photo's **Send
  picture to buddy** shares only that annotated image via the Web Share
  API (download-and-attach fallback) with no extra text. The compressed
  annotated image is stored with the meal in the user's own Claude/browser
  storage (the original is not kept on this target) under the same 7-day /
  end-of-day retention rules.

Photo data model: each meal stores `photos: MealPhoto[]`
(`src/models/photos.js`) — `{ id, createdAt, dataUrl | url, dishes, lines }`
where `dishes` are the dishes seen in that photo and `lines` its
annotation. **Backward compatibility:** legacy single-photo shapes
(`meal.photo`, `meal.mealPhoto`, `meal.annotatedPhoto`, `meal.photoUrl`,
`meal.photoDataUrl`, and alias fields inside a photo object) migrate into
the list on load/import with no data loss; a photo present in both shapes
is kept once, and migration never truncates. **Limits:** max **6 photos
per meal** (adding beyond that fails with a clear message); inputs over
20 MB or non-images are rejected clearly; every photo is resized
(max 1080px) and re-encoded as JPEG stepping down until it fits the
per-photo storage budget (~320 KB) before storing, and if total photo
storage or the platform quota is full, adding fails with a clear
"storage full" error and the photo is not stored — logged dishes stay and
nothing is silently dropped. Photo handling and retention: photos are
stored only in the user's own sandbox/account/browser, attached to that
meal/day so they can review what they ate (Muse may also keep the
original beside the annotated version). **All photos are auto-deleted
after 7 days** from when each was taken/uploaded (cleanup on app
open/load and on render; legacy photos without a timestamp age from their
entry date); the confirmed logged dishes, portions and nutrition remain
permanently in the day entry. Show each photo's expiry where practical,
and warn that a picture the user wants to keep or send should be
shared/downloaded before it expires. Photos are **never auto-sent** and
are never included in the daily accountability WhatsApp/email summary or
exports (JSON backup strips them). The only sharing path is the separate
per-photo **Send picture to buddy** button, tapped explicitly for that
photo; no standing consent carries over to other photos. The user can view
and **remove** any saved meal photo at any time; removing it does not
delete the logged dishes. Erase-all and clear-day remove photos too.

Optional daily auto-clear: Settings has an **"Auto-clear meal photos at
end of day"** toggle (`settings.autoClearMealPhotosDaily`, **default OFF**).
The 7-day auto-deletion above is the baseline and always applies; turning
this toggle on shortens retention to the current day — on app open and
whenever a new day starts, all photos from previous days are deleted
automatically, while their logged dishes, portions and nutrition remain.
A **"Clear today's photos"** button in Settings deletes the current day's
meal photos (all meals) immediately on tap, again keeping the logged
dishes. Neither action asks for confirmation per photo — the toggle/button
tap is the consent — and neither ever sends a photo anywhere.

## Dish database

700+ built-in dishes (732 in the reference implementation): North/South
Indian, Karnataka, Maharashtrian, Gujarati, Punjabi, Bengali, Kerala,
Andhra/Telangana, chaat/street food, namkeen, sweets, fruits, nuts/seeds,
dairy, eggs, chicken/meat/fish/seafood, continental, Chinese/Asian,
salads/soups, beverages, millets/health foods, protein foods. Includes the
5 Sorry Sugar coffee premix flavours (1 x 20 g sachet in water, brand-stated
39 kcal, zero added sugar/monk fruit/skimmed milk, sosorrysugar.com checked
2026-12-22; protein/carbs/GL/caffeine are labelled estimates where the brand
does not publish per-flavour values). Includes godi dosa
(Karnataka wheat/atta dosa, 1 medium dosa, labelled nutrition estimate).

Each dish: name, typical serving, kcal, protein g, carbs g, fat g, fibre g,
glycemic load, category (veg, dal, grain, dairy, egg, meat, fruit, nut,
snack, sweet, drink), optional aliases, and an optional per-dish `micros`
object. Micros — iron, calcium, vitamin C, B12, B6, caffeine, **vitamin D
(IU), vitamin K2 (mcg), magnesium, zinc, potassium, sodium, folate,
vitamin A, vitamin E, EPA, DHA, collagen** — are estimated per category
(with named overrides where a category guess would mislead, e.g. ragi
calcium, salmon EPA/DHA/vitamin D, coffee/tea caffeine). A micro that is
**unknown** for a category/dish (e.g. vitamin D or EPA/DHA in a generic
meat/fish dish; any field missing from a custom dish's `micros`) contributes
0 and is flagged in `_unknown`: totals are then shown as partial estimates
("≥ value", gap noted) — missing values are never invented. All values are
rough typical-serving estimates.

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
Settings, capped (200) and sanitized on load/import. On the **Muse**
target, a corrected photo detection or a not-in-database dish is researched
and calculated by Muse and added here automatically with a source note
(see *Dish-correction learning* under Meal photo snap above); on the
Claude/browser target custom dishes are manual-only, with user-entered
values.

## Analyse (Day / Week / Month / Body / Activity tabs)

The Analyse tab (bottom bar: Today / Analyse / Lab / Send / Settings) has a
segmented **Day | Week | Month | Body | Activity** control. Lab reports have
their own top-level **Lab** tab (see *Lab reports* below); Analyse shows a
small link card to it, and an old `blood` subtab value falls back to Day. All figures are rough food-based
estimates, labelled as such, never medical advice. Averages count only days
with logged food (kcal > 0); completion averages count days with an entry.
Unlogged days are shown as gaps, never invented. Every tab has an **Analyse with Muse** button for that period (Analyse
with Claude on the Claude target — see *Analyse with Muse / Claude* below)
and a graceful empty state when there is little or no data. Copy-paste is
only a secondary fallback, never the primary flow.

References (RDA-ish, ICMR-style rounded, labelled estimates — not personal
targets) — average Indian man: 2100 kcal, 60 g protein, 300 g carbs,
65 g fat, 30 g fibre, 19 mg iron, 1000 mg calcium, 80 mg vit C, 2.2 mcg
B12, 1.9 mg B6, 600 IU vitamin D, 55 mcg vitamin K2 (vitamin K reference,
approximate), 340 mg magnesium, 17 mg zinc, 3500 mg potassium, 2000 mg
sodium (limit, inverted), 300 mcg folate, 1000 mcg vitamin A, 15 mg
vitamin E, 250 mg EPA+DHA guide, 400 mg caffeine, GL guide ~100/day.
Average Indian woman: 1700 kcal, 55 g protein, 240 g carbs, 55 g fat,
25 g fibre, 29 mg iron, 1000 mg calcium, 65 mg vit C, 2.2 mcg B12,
1.9 mg B6, 600 IU vitamin D, 55 mcg K2, 310 mg magnesium, 13 mg zinc,
3500 mg potassium, 2000 mg sodium, 300 mcg folate, 840 mcg vitamin A,
15 mg vitamin E, 250 mg EPA+DHA, 400 mg caffeine, GL guide ~80/day.
Collagen has no daily reference; grams are shown and counted in protein. Per-meal glycemic-load rating: low < 10, medium < 20,
high ≥ 20 (scaled by reference limit ÷ 100).

- **Day** (selected day): stat cards (goals %, kcal, protein, glycemic
  load); deterministic insights — went well / low or missed / tips for
  tomorrow (air-fried veggies gate, protein/fibre vs reference, high-GL
  meals, steps, missed required items); day-vs-reference bars in three
  groups — **Macros** (calories, protein, carbs, fat, fibre), **Vitamins**
  (D, K2, C, B12, B6, folate, A, E) and **Minerals & other** (iron,
  calcium, magnesium, zinc, potassium, sodium inverted, omega-3 EPA+DHA,
  caffeine inverted) — each bar labelled with its **food vs supplement**
  source split and "≥" when some foods have unknown values, with macro
  split; a **Sources** card on the same Day page showing which logged
  food or supplement contributed each macro/micro - top 3 contributors per
  nutrient with amount and percentage of the day total, then an all-items
  table (meal/time, servings, macros and micros per item; contributions
  sum back to the day totals, unknown food micros stay "≥" gaps, a deleted
  custom supplement shows nutrients unknown); per-meal table (kcal, protein, carbs, fat, fibre, GL) and
  micros-per-meal table (iron, calcium, magnesium, zinc, vit C, vit D,
  B12), both with day totals; estimated
  sugar/insulin curve 06:00–24:00, each meal peaking ~50 minutes after its
  time, height from meal glycemic load, labelled a food-based estimate.
- **Week** (7 days ending on the selected day): week score and streak,
  average kcal/protein; bar charts by day for completion % (80% streak
  line), calories, protein and glycemic load vs reference limits; weekly
  average bars vs reference; patterns — best/lowest day, air-fried veggies
  missed count, average steps and steps-goal days, weight change over the
  week; day-by-day table; supplement ideas (below); weight trend.
- **Month** (calendar month, prev/next navigation, never future months):
  completion heatmap calendar (green ≥ 80%, amber 40–79%, red < 40%,
  dashed outline = not logged; tapping a day opens it in the Day tab);
  average completion, longest ≥80% streak in the month, average kcal,
  weight change; insights (days logged, air-fried adherence %, steps total
  and goal days, average protein vs reference, days over the GL guide,
  weight change); monthly average bars vs reference with period totals;
  most-logged foods (dish servings + quick chips, top 8); supplement ideas;
  weight trend for the month.
- **Body** (weekly measurements): see *Body measurements* below — body
  diagram with tape rings, latest vs previous, trends and history.
- **Activity** (live GPS run/walk/cycling): see *Live activity tracking*
  below — activity picker, start/pause/resume/finish, live distance,
  pace (run/walk) or speed km/h (cycling), splits, GPS strength, route,
  history, weekly distance per activity, manual entry.
- **Supplement ideas (food first)** on Week and Month: needs ≥ 3 days with
  logged food in the period; lists nutrients averaging under 75% of
  reference with food tips and "discuss with your doctor" framing and an
  iron-testing caution. Vitamin D/K2/EPA/DHA estimates are partial and
  include logged supplements. No doses.
- **Lab reports** are not an Analyse subtab: see the top-level Lab tab below.

## Supplements

Built-in catalogue (`src/models/supplements.js`) with **typical label
strengths** (not dose recommendations): vitamin D3 (2000 IU), vitamin K2
MK-7 (100 mcg), D3+K2 combined (600 IU + 55 mcg), vitamin C (500 mg),
collagen peptides (10 g), omega-3 (600 mg EPA+DHA = 360 EPA + 240 DHA),
magnesium (176 mg elemental), vitamin B12 (1500 mcg), iron (30 mg
elemental), calcium
(500 mg elemental), zinc (15 mg elemental), multivitamin (1 tablet,
typical broad label), whey/protein powder (24 g protein). Strengths are
**editable per user** in Settings (`settings.supplementStrengths`;
nutrients scale proportionally), and users can **add custom supplements**
(name, strength, unit, main nutrient counted; `settings.customSupplements`,
deletable). The Today **daily supplement checklist is grouped by time of
day** — Morning / Lunch / Dinner / Night (`settings.supplementSchedule`;
a generic example schedule ships by default: B12 morning, D3+K2 and
omega-3 at lunch, omega-3 again at dinner, magnesium at night — editable,
deletable and addable in Settings, nothing auto-ticked, not a
recommendation). The same supplement may occupy several slots; each
ticked slot counts its per-dose nutrients. Servings log per day
(`day.supplementLog: [{id, name, qty, slotId?, timeOfDay?}]`, 0.5 steps;
legacy entries without a slot still count; the legacy `day.supplements`
tick is derived). Unscheduled catalogue items remain under "Other
supplements". Supplement nutrients **count into the
same macro/micro day totals** as food (collagen/whey into protein, omega-3
into EPA/DHA and fat, etc.), always **labelled by source** in Analyse
("food X + supplements Y"). A deleted custom supplement's past log entries
stay readable by name but contribute no nutrients (unknown, not invented).
Supplement names/strengths never go to the buddy — the summary shows only
the tick. Follow-the-label / discuss-with-your-doctor framing throughout.

## Lab reports (private, top-level Lab tab)

Generic, private record-keeping — **never sent to the buddy**, never in
summaries or photo shares, no diagnosis. The app asks **"Have you had
recent blood work?"** (Today nudge card when nothing is recorded or the
next test is due/overdue; snoozable 30 days, button opens the Lab tab) and
the dedicated **Lab** dashboard tab (between Analyse and Send) holds:

- **Add a report:** date, optional **photo/PDF upload placeholder** (the
  reference/Claude/browser build keeps only the file name and asks for
  manual values; a Muse copy may read the report in the user's sandbox and
  prefill values for confirmation — the file never leaves the sandbox),
  and **manual marker entry**: vitamin D (25-OH), B12, ferritin, serum
  iron, calcium, HbA1c, total/LDL/HDL cholesterol, triglycerides, TSH,
  magnesium, zinc — each with its usual unit. Reports are stored dated
  (`state.bloodWork.reports`), sanitized on load/import, deletable, and
  included in the user's own JSON backup / erase-all.
- **Latest markers** across reports, with values outside the range
  commonly printed on lab reports flagged only as "low/high vs common lab
  range — discuss with your doctor" (the user's own lab range wins).
- **Overview cards:** latest report date (and reports on file), markers
  recorded (n of 13), count outside the common range, next test due.
- **Marker dashboard:** one card per marker — latest value + unit + date,
  the common reference range text derived from the marker's low/high
  bounds (labelled as the commonly printed range; the lab's own range
  wins), out-of-range flag where applicable, and the trend across reports
  (sparkline, dated value series, delta vs the previous report; direction
  is descriptive only, never good/bad). Flagged markers sort first.
- **Supplements vs markers:** supplements logged in the last 30 logged
  days (name, days logged, last date) lined up against their related
  markers' latest values/flags. Side-by-side record-keeping only — no
  claim a supplement changed a value, no dosing advice.
- **Next-test due:** latest report date + a configurable interval
  (**3, 6 or 12 months**, default 6); status ok / due-soon (within a
  month) / overdue drives the Today nudge.
- **Suggested next panel:** rechecks for flagged markers, markers tied to
  supplements the user actually logs (e.g. D3 → vitamin D + calcium,
  iron → ferritin/CBC, omega-3 → lipid profile), or a common baseline
  panel when nothing is recorded — framed as a starting point to discuss
  with a doctor, never as a prescription or diagnosis.

- **Supplement suggestions (explicit tap only):** a **Suggest
  supplements** button in the Lab tab asks the user's own Muse (host hook
  `window.__trackerSuggestSupplements`; Claude/browser copies get a
  copy-paste research prompt instead) to review the latest markers and
  flags, untested markers, recent macro/micro daily averages (with the
  logged-day count, so sparse logging is called out, not overstated) and
  the current supplement log, then research cheap, well-reviewed products
  on Indian retailer sites (e.g. HealthKart, Tata 1mg, Apollo,
  Amazon.in). Each suggestion shows product, retailer, strength, pack,
  price, per-day cost, rating/review count, link, why it relates to a
  marker/gap, and cautions (interactions, upper limits). Results are
  cached with the research date (`bloodWork.suggestions`) and refreshed
  on demand; prices/ratings are live only at research time and
  unverified fields are shown as not verified, never invented.
  Informational only — no diagnosis, prescription or dosing instruction,
  no supplement for a merely untested or in-range marker, nothing bought
  automatically, and the user is told to check with their doctor/coach
  first. Markers leave the device only on that explicit tap (or in a
  prompt the user copies); suggestions never enter the buddy summary or
  CSV.

## Body measurements (weekly, visual)

Weight and tape measurements are a **weekly Sunday-morning ritual**, not a
daily chore. Model: a dated list `measurements` in the same storage blob,
one entry per date, each `{ date, weightKg, weightSource, neckCm, upperArmCm,
chestCm, waistCm, hipsCm, thighCm }` — lengths always stored in **cm**, weight in
kg; any field may be blank. Values are sanitized to plausible ranges on
load/import; entries start **blank for every user** (no defaults baked in).
Legacy daily `body` fields (weight/waist/hips/chest/arms/thighs) seed the
list on first load, collapsing carried-forward repeats; saving a weekly
entry mirrors weight/waist/hips/chest/upper-arm/thigh back into that day's
body fields so summaries and weight trends stay in sync.

- **Weight source:** weight is **manual entry OR Apple HealthKit sync**.
  Every weight carries `weightSource`: `"manual"` (typed in the app — Body
  tab or the Today card's manual weight entry; legacy entries count as
  manual) or `"health"` (synced from Apple HealthKit by a Muse copy).
  The source is labelled wherever the latest weight shows (Today card,
  Body tab, history ♥/✎, summaries). **A manual weight is never silently
  overwritten by a sync**: a HealthKit sync for a date that already has a
  manual weight is skipped and reported; sync may fill a blank date or
  refresh a previous health-sourced value. Claude/browser copies have no
  HealthKit access, so weight there is manual entry only.
- **Entry UI (Analyse → Body):** body diagram (inline SVG silhouette with
  tape rings at neck, upper arm, chest, waist, hips, thigh) beside a
  measurement list; tapping a ring or row focuses that field ("tap a
  measurement to change it"). Guidance text: "Use a soft tape: snug on the
  skin, not tight", with a per-site hint. **cm / inches toggle**
  (display-only, persisted as `settings.measurementUnit`; stored cm).
  Date picker (no future dates), save/edit/delete an entry, history table
  (tap a date to edit).
- **Visual tracking:** latest values with change chips vs the previous
  entry, **waist-hip ratio** (waist ÷ hips, 2 dp) with its change, distance
  to target weight if set, and a trend line chart per field (weight + each
  site, last ~26 entries) with first→latest delta. Sparse data shows
  graceful empty states; never invent values.
- **Sunday prompt:** on Sunday, if no entry in the last 7 days, Today and
  Analyse → Body show a Sunday check-in card inviting weight + tape
  measurements. In Muse this pairs with a proactive Sunday-morning
  reminder (below); on Claude/browser it is in-app only.
- **Exports:** measurements are in the JSON backup, CSV columns (neck,
  upper arm, thigh, waist-hip ratio alongside weight/waist/hips/chest),
  and Analyse-with-Muse/Claude prompts (Body tab button; appended to
  Week/Month prompts). **Buddy-summary consent:** measurements/weight appear
  in the WhatsApp/email summary only when the user ticks the clearly
  labelled checkbox beside the summary preview (default off, persisted as
  `settings.includeMeasurementsInSummary`); when ticked the summary carries
  the latest entry on/before that date with change vs the previous entry.

## Live activity tracking (GPS run / walk / cycling, no subscription)

Free Strava-style activity tracking from inside the tracker, using the
phone's own GPS (`navigator.geolocation.watchPosition`, high accuracy).
No account, no subscription, no map-tile service or API key. Model code:
`src/models/activities.js`; controller: `src/controllers/run.js`.

- **Activity picker:** Run 🏃 / Walk 🚶 / Cycling 🚴 (Analyse → Activity,
  plus Run/Walk/Cycling buttons on the Movement card). Run and Walk show
  pace (min/km); Cycling shows speed (km/h). Per-km splits for all three
  (cycling splits also show that km's average speed).
- **Model:** a dated list `runs` in the same storage blob (legacy key;
  blob version 6, older blobs load fine). Each activity: `{ id,
  type: run|walk|cycling, date, startedAt, distanceM, durationSec,
  movingSec, splits[] (seconds per km), route[] ({lat, lon, t}
  downsampled to ≤500 points), source: gps|manual|health, hrAvgBpm,
  hrMaxBpm, hrSource: manual|health|null, caloriesKcal (rough MET
  estimate), notes }`. **Migration:** entries saved before Walk/Cycling
  (no `type`) load as `type: "run"`; aliases (walking, bike…) normalise.
  Sanitized on load/import to plausible ranges; route capped and
  coordinates rounded. Saving an activity mirrors it into that day's
  workout chip + km field for its type only.
- **Live screen:** Start / Pause / Resume / Finish & save / Discard. Live
  distance (haversine), elapsed time, current pace/speed (smoothed over
  ~30 s), average pace/speed, per-km splits (interpolated at each km
  boundary), GPS accuracy in metres with a 0–5 bar signal-strength
  indicator, rough calorie estimate, and the route polyline drawn on a
  plain SVG canvas scaled to fit (no external tiles). A screen wake lock
  is requested best-effort and re-requested on return to foreground.
- **Per-activity GPS filtering:** fixes with accuracy worse than ~50 m do
  not add distance. Jump/teleport rejection uses a per-activity speed
  ceiling — Walk 6 m/s, Run 12 m/s, Cycling 25 m/s — so a genuine cycling
  descent is kept while the same jump on a walk is rejected. Sub-threshold
  jitter (2 m walk/run, 5 m cycling) is ignored; rejected fixes still
  update the accuracy display. Moving time accumulates only above the
  activity's moving-speed floor (walk 0.4, run 0.5, cycling 1.0 m/s).
  Pausing clears the last point so the pause gap never counts as distance.
- **Calories:** rough MET-based estimate only, always labelled
  ("~kcal, rough MET estimate"): MET from the activity's average-speed
  band × body weight (latest known weight, else an assumed 70 kg, flagged
  as assumed) × moving hours. Never presented as measured.
- **Movement/steps context:** activities **never** write the day's step
  count — cycling is not steps, and walk/run steps are already in the
  phone step total when it syncs (adding them would double-count). Steps
  carry a source (`manual` | `health`); a manual step entry is never
  overwritten by an Apple Health sync.
- **Permission states:** unsupported geolocation, permission denied,
  timeout and unavailable each show clear guidance (allow location in
  Settings, move outdoors) and manual entry remains available.
- **Manual entry fallback:** activity type, date, distance (km), time
  (minutes), optional avg HR, notes; pace/speed and calorie estimate
  calculated. History list (all types) with view/delete; weekly distance
  per activity plus all-activity total and an 8-week distance trend.
- **Heart rate:** **not live** — a web app cannot stream Watch HR. In
  Muse, Apple Health HR attaches afterwards to ONE finished activity,
  contextually: the host pushes `window.__trackerSyncActivityHr(idOrActivity,
  hrAvg, hrMax)` (legacy `__trackerSyncRunHr`) or answers
  `window.__trackerFetchActivityHr(activityWithoutRoute)` ->
  `{hrAvgBpm, hrMaxBpm}` on the Attach tap only (never on finish). A manually entered HR is
  never overwritten. Claude/browser copies have no host hook and use
  manual HR entry (manual form or activity detail). Background GPS is
  fragile: locking the screen or switching apps may pause location
  updates, so keep the tracker open with the screen on. GPS accuracy
  varies with surroundings.
- **Privacy:** route coordinates stay in the user's own sandbox/browser,
  labelled as such. They are in the JSON backup (the user's own file) but
  **never** in the buddy summary, CSV or Analyse prompts. Each activity
  type's distance/time and pace-or-speed appear in the WhatsApp/email
  summary (including the workout line) only when the user ticks that
  type's own include checkbox — Run, Walk and Cycling are separate,
  **all default off** (`settings.includeActivitiesInSummary`; the legacy
  `settings.includeRunsInSummary` migrates to the Run opt-in only, never
  Walk/Cycling). CSV carries per-day distance/time/pace-or-speed/avg-HR/
  est-kcal columns per activity type. Analyse prompts (Activity tab;
  appended to Week/Month) carry activity stats without coordinates.

## Muse milestone notifications (Muse-native)

Inside Muse, the assistant can proactively nudge the user — this is a
native-integration feature of the Muse target, driven by the tracker data
in the user's own sandbox and the `milestoneNotifications` setting
(default on, toggle in Settings). During Muse onboarding, Muse offers and,
with the user's agreement on timing, sets up scheduled check-ins that read
the tracker first and **only notify when relevant**:

- **Morning start:** gentle prompt to begin the day (hot water, jeera) if
  nothing is ticked yet.
- **Pre-lunch:** reminder for the mandatory air-fried veggies before lunch,
  only if not already ticked.
- **Evening steps check:** if steps are below goal, say how many remain.
- **Night wrap-up:** list required items still incomplete (detox,
  meditation, Yoga Nidra, dinner) and prompt to send the buddy summary.
- **Sunday measurements:** Sunday morning, ask the user to record weight
  and tape measurements (neck, upper arm, chest, waist, hips, thigh) in
  Analyse → Body — only if no entry in the last 7 days; celebrate
  waist/weight progress vs the previous entry when they log it.
- **Weekly analysis ready:** once a week, summarise the Week tab (score,
  averages, patterns) in chat.
- **Monthly analysis ready:** at month end, summarise the Month tab
  (heatmap consistency, weight change, most-logged foods).

Milestones are celebrated when they happen: streaks of 3/7/14/30 days,
first 100% day, a full week/month of logging, steps-goal streaks, and
weight milestones toward the user's target. Rules: respect the setting
(off = no nudges), respect quiet hours / user-chosen times, never nag
about items already done, keep messages short and kind, never present
estimates as medical advice, and never send tracker data anywhere except
back to the user (buddy summaries remain user-initiated).

Claude artifacts cannot proactively notify: on the Claude/browser targets
milestones and analysis appear **in-app only** (Analyse tabs incl. the
Sunday measurements prompt card, streak display). The setting is stored but only Muse acts on it.

## Home Screen access (platform extras)

- **Muse:** the space provides a glanceable **widget view** — today's
  progress %, goals done out of 9, streak, next incomplete item, steps vs
  goal. Users pin it with Muse's Space widget (iPhone: long-press Home
  Screen → Edit → Add Widget → Muse → Space, then Edit Widget to pick the
  tracker; Android: Widgets → Muse). Tapping the widget opens the tracker.
  Onboarding hand-over must walk the user through this.
- **Claude:** no live widget; users pin a **shortcut** instead — open the
  artifact link in the browser → Share → Add to Home Screen. Hand-over
  instructions must include this.

## Summaries and exports

**WhatsApp/email daily summary** (plain text, in this order): title with date;
hot water `x/goal glasses` + mark; jeera water; breakfast; midday snack
(optional); **air-fried veggies line** (`had ✅` / `not had ❌`) immediately
before lunch; lunch; evening snack (optional); dinner; workout (optional);
calf raises and eye-blinking `x/target times`; supplements (tick only —
names/strengths are private); steps; soaked
nuts; night detox; meditation; yoga nidra; body measurements/weight **only if the
consent checkbox is ticked** (latest entry + change vs previous; otherwise
no measurement values at all); run/walk/cycling distance/time and
pace-or-speed **only for activity types whose own include checkbox is
ticked** (all default off; route coordinates never); mood if present; estimated kcal/protein/glycemic load if food logged; meal photos **never** (annotated photos are shared only via each photo's separate **Send picture to buddy** button on explicit tap — image only, no extra text — never in this daily summary); **blood work never**; final line
`Done: x/9 items, y% overall`. Neuro mints never appear. WhatsApp sends via
`wa.me/<buddy number>` (10-digit numbers get country code 91 prefixed; blank
number opens the contact picker). Email uses `mailto:` to the buddy email
with daily + weekly summary in the body.

**Weekly summary:** the last 7 logged days' summaries plus streak and week
score (measurements, if consented, appear once in the daily summary, not
repeated per day).

**Analyse with Muse / Claude (primary, native — not copy-paste):** every
Analyse tab (Day/Week/Month/Body/Activity) and the Send tab has an *Analyse … with
Muse* button. In a Muse-built copy it runs native analysis — an in-app AI
action over the tracker data, or handing the period to the user's Muse in
chat — and shows the result in the tracker/chat with no copy-paste. In the
Claude artifact the button reads *Analyse … with Claude* and calls Claude
from inside the artifact on the viewer's usage. Only the plain browser
reference copy, which has no native assistant, falls back — honestly
labelled — to explaining this and copying the analysis prompt, with a
secondary *Copy prompt instead* link everywhere. (Reference code exposes a
`window.__trackerAnalyse(prompt, kind)` host hook for the Muse space
 action and feature-detects `window.claude.complete` in Claude.) The prompt asks for what
went well, what was low, likely sugar/insulin peaks and causes, and 3–4
practical Indian-food fixes, with summary, meal times, estimated totals and
the rough-estimate caveat.

**CSV export** (Excel-compatible, UTF-8 BOM): one row per logged day — date,
completion %, items done, hot water, jeera, per-meal text/kcal/protein,
air-fried veggies, sautéed vegetables, rotis (lunch/dinner), steps, workout,
running km, burpees, per-activity (run/walk/cycling) distance/time/
pace-or-speed/avg HR/est. kcal, calf/eye rounds, supplements, soaked nuts, neuro mints,
night detox, meditation, yoga nidra, body measurements, mood, day totals
(kcal, protein, carbs, fat, fibre, iron, calcium, vit C, B12, B6, caffeine,
estimated glycemic load), supplements taken (names × servings — the user's
own export), and micro totals (vitamin D IU, K2 mcg, magnesium, zinc,
potassium, sodium, folate, vitamin A, vitamin E, EPA, DHA, collagen).
Blood work is not in the CSV; it travels only in the JSON backup.

**JSON backup:** `{ version: 6, settings, entries, measurements, runs, bloodWork }` export/import (older versions still import; meal photos are stripped from the export and legacy single-photo entries migrate to `meal.photos[]` on import). Import
sanitizes everything (settings first so custom dishes resolve), never trusts
raw JSON, and merges by date. **Clear day** keeps body measurements and activities.
**Erase all** deletes entries, settings, measurements, activities and blood work after confirmation.

## Settings

Buddy WhatsApp number, buddy/summary email, **include-measurements-in-
summary consent checkbox (default off; same control on Send tab and in
Settings)**, **per-activity include-in-summary consent checkboxes for
Run, Walk and Cycling (all default off; distance/time and pace-or-speed
only, never route)**, **"Auto-clear meal photos at end
of day" toggle (default off; previous days' meal photos deleted
automatically on app open/new day, plus a "Clear today's photos" button;
7-day deletion remains the baseline; logged dishes always remain)**,
steps goal (default 5,000), hot
water goal (default 2 glasses), work-hour breaks target (default 10), target
weight, nutrient reference (average Indian man/woman), **supplement
strengths (editable) + add-your-own-supplement**, custom-dish list with
delete, data erase. All settings start blank/default for every new user and
persist through the platform storage adapter. The buddy contact keys are
`buddyWhatsapp` / `buddyEmail`; loaders must also accept the legacy
`coachWhatsapp` / `coachEmail` keys from before the rename so saved data and
old backups keep working.

## Storage adapter contract

The app code is platform-neutral except for one adapter with async
`get(key)`, `set(key, value)`, `delete(key)` over string values, storing one
JSON blob (`{ version: 6, settings, entries, measurements, runs, bloodWork }`) under a single key:

1. **Claude:** `window.storage` with `shared=false` (private per user).
2. **Muse:** the space's sandbox database (fullstack) — same blob shape or
   equivalent tables, plus Apple Health steps/weight tap-to-sync (manual only) with source/
   date shown, manual entry always available, manual edits never silently
   overwritten. Meal photos (up to 6 per meal, `meal.photos[]`) also live
   only in this sandbox (attached to meal/day, user-removable per photo,
   erased by erase-all, and **auto-deleted after 7 days** while logged
   dishes remain — or at end of day if the user enables the default-off
   **"Auto-clear meal photos at end of day"** toggle, with a **"Clear
   today's photos"** button for immediate removal). Other targets store
   the compressed annotated image in the same `meal.photos[]` shape inside
   the blob; photos are stripped from exports on every target.
3. **Browser fallback:** `localStorage`; in-memory as last resort.

Legacy data (old sautéed-vegetables lunch gate, earlier local-storage key)
must migrate without losing completion credit. Loaded/imported data is always
sanitized into the expected shape before use.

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
   bloodwork.js          summary.js  (SummaryChannel)
   photos.js  (meal photos: list, migration, retention)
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
  enter summaries; the buddy photo share payload is the annotated image
  only, with no text.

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
