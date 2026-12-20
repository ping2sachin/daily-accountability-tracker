# Daily Accountability Tracker — GitHub Pages + Supabase

A daily health/nutrition accountability tracker you fully own: static
frontend on GitHub Pages (no build step), Supabase for login + Postgres.
Each user's data is private to their account, enforced by database
row-level security (RLS) — not just hidden in the UI.

Features: 9 required daily items with partial credit (⚠️ for partial),
optional items excluded from the percentage, meal logging with quick chips
and a searchable 244-dish Indian / South Indian / continental / fruit / nut
database, roti & katori counters, recent-foods shortcuts, body measurements
carried forward, mood, Dashboard with macro/micro bars, weekly averages,
estimated glycemic-load curve and 7-day bars, weight trend, streaks,
past-day editing, WhatsApp/email summaries, CSV (Excel) export, JSON
backup export/import, and a "Copy for AI analysis" button (no API keys in
the frontend). Nutrition and glycemic-load numbers are rough food-based
estimates, not medical advice or measured blood sugar/insulin.

## Architecture

```
Browser (GitHub Pages, static HTML/CSS/JS)
   │  Supabase JS client, public anon key
   ▼
Supabase Auth (email magic link + Google OAuth)
Supabase Postgres ── profiles, daily_entries
                     RLS: auth.uid() = owner on every policy
```

There is no server to run and no build step. The app works from a repo
subpath (`https://<user>.github.io/<repo>/`) because all asset paths are
relative.

## Setup (one time, ~15 minutes)

### 1. Create the Supabase project

1. Sign up at <https://supabase.com> and create a new project (free tier is fine).
2. In the project, open **SQL Editor → New query**, paste the contents of
   [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
   This creates `profiles` and `daily_entries`, enables RLS with per-user
   select/insert/update/delete policies, indexes, and a trigger that
   creates a blank profile row for each new user.
3. Open **Project Settings → API** and note the **Project URL** and the
   **anon public** key.

### 2. Configure auth in Supabase

1. **Authentication → Providers → Email**: enabled by default (magic links).
2. **Authentication → Providers → Google**: enable it and paste a Google
   OAuth client ID/secret. Create those in Google Cloud Console
   (APIs & Services → Credentials → OAuth client ID → Web application),
   with the authorized redirect URI Supabase shows you
   (`https://<project-ref>.supabase.co/auth/v1/callback`).
3. **Authentication → URL Configuration**:
   - **Site URL**: your GitHub Pages URL, e.g.
     `https://<your-github-username>.github.io/daily-accountability-tracker/`
   - **Redirect URLs**: add the same URL (and `http://localhost:8000/` if
     you test locally). Magic-link and Google sign-in return here.

### 3. Fill in `config.js`

Edit [`config.js`](config.js) with your Project URL and anon key:

```js
export const SUPABASE_URL = "https://<project-ref>.supabase.co";
export const SUPABASE_ANON_KEY = "<anon public key>";
```

Commit this file — see the security notes below for why the anon key is
safe to publish and which key must never be published.

### 4. Create the GitHub repo and push

```bash
git init
git add .
git commit -m "Daily Accountability Tracker"
git branch -M main
git remote add origin https://github.com/<your-github-username>/daily-accountability-tracker.git
git push -u origin main
```

### 5. Enable GitHub Pages

In the repo: **Settings → Pages → Build and deployment → Source:
GitHub Actions**. The included workflow
([`.github/workflows/pages.yml`](.github/workflows/pages.yml)) deploys on
every push to `main`. After the first run, your app is live at
`https://<your-github-username>.github.io/daily-accountability-tracker/`.

On iPhone: open that URL in Safari → Share → **Add to Home Screen** to use
it like an app. No compiling, no App Store.

### Local preview

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```

Add `?demo` to the URL for a local-only demo mode (data in browser
localStorage, no login) — handy for previewing before Supabase is set up.
If `config.js` still has placeholders, the app shows a setup banner
instead of a broken login.

## Security notes

- **Anon key is public by design.** It only identifies the project. Every
  table has RLS enabled and policies require `auth.uid()` to match the row
  owner, so a signed-in user can only ever read/write their own rows, and
  unauthenticated requests can access nothing (no `anon` policies).
- **Never put the `service_role` key in this repo or any frontend code.**
  It bypasses RLS completely. It belongs only on a trusted server.
- **No personal data is baked in.** Coach WhatsApp number, email and goals
  are per-user settings stored in that user's own `profiles` row, blank by
  default. The dish database contains only generic nutrition estimates.
- Imported JSON backups are sanitized/coerced before use, and rendered
  values are HTML-escaped.
- Users can export (CSV/JSON) and erase all of their data from
  Settings & export. Deleting a Supabase auth user cascades to their rows.

## Connecting Muse later (Apple Health sync, analysis)

Once this is hosted, Muse can talk to your Supabase project through its
REST API as a custom connector, so Jarvis can e.g. push Apple Health
steps/weight into today's `daily_entries` row or read your week for
analysis — your app and data stay under your control:

- Base URL: `https://<project-ref>.supabase.co/rest/v1/`
- Tables: `daily_entries` (filter `entry_date=eq.YYYY-MM-DD`),
  `profiles`. The `data` jsonb column holds the checklist payload;
  `completion_percent` and `items_done` are denormalised for quick queries.
- Auth: use a dedicated Supabase user for the connector and sign in via
  Supabase Auth to get a JWT (RLS then scopes it to that user), or — only
  inside Muse's secure credential store, never in this repo — the
  `service_role` key. Prefer the scoped-user JWT.
- Apple Health itself is read by Muse on your iPhone; the connector just
  writes the synced steps/weight into Supabase. Manual edits in the app
  remain the source of truth if you change a value afterwards.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page shell: auth view, checklist/dashboard/settings tabs |
| `app.js` | App logic: auth, state, scoring, dashboard, summaries, export |
| `dishes.js` | 244-dish database with rough nutrition estimates |
| `styles.css` | Mobile-first styling |
| `config.js` / `config.example.js` | Supabase URL + anon key (placeholders until you fill them) |
| `supabase/schema.sql` | Tables, RLS policies, indexes, triggers |
| `.github/workflows/pages.yml` | Deploy to GitHub Pages on push to `main` |
