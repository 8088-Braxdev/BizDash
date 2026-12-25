# BizDash — landing page + customer app

Both are in this repository and served from one link:
**https://bizdash.braxcode.com**

| Path | What it is |
| --- | --- |
| `/` | Landing page (plain HTML/CSS/JS, files at repo root) |
| `/app/` | Customer app (React + Vite, source in `app/`) |

The admin panel is **not** in this repo. It lives in its own repo
(`8088-Braxdev/BizDash-Admin`) and its own site:
**https://biz-dash-admin.vercel.app**

## Folder layout

```
index.html, style.css, script.js, legal/   landing page
sitemap.xml, robots.txt                    search engine files
app/                                       customer app (src/, public/, supabase/)
scripts/assemble.mjs                       copies landing + app build into dist/
vercel.json                                install, build and publish dist/
```

## Build locally

```bash
npm --prefix app ci
npm --prefix app run build     # builds app/dist
npm run build                  # copies landing + app into dist/
python3 -m http.server 8080 --directory dist
# open http://localhost:8080/ and /app/
```

`app/` can also run the normal Vite dev server:

```bash
npm --prefix app run dev       # http://localhost:5173/app/
```

## Deploy on Vercel

`vercel.json` at the root does everything:

- install: `npm --prefix app ci`
- build: `npm --prefix app run build && node scripts/assemble.mjs`
- output: `dist/`
- rewrites `/app` and `/app/*`

The Vercel project for `bizdash.braxcode.com` is connected to this repository.
Pushes to `main` deploy the landing page and the app together.

The Supabase URL and anon key are public and set as safe defaults in
`app/src/supabaseClient.js`. On Vercel, set:

| Variable | Used by |
| --- | --- |
| `VITE_VAPID_PUBLIC_KEY` | App build (Web Push public key) |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Optional; override the defaults |

## Push notifications

Web Push needs three matching values:

1. **Supabase secrets** for the `trial-reminders` function:
   `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
2. **Vercel env var** `VITE_VAPID_PUBLIC_KEY` with the same public key, set for
   Production and Preview. Redeploy after changing it.
3. **App deployment**: the built JS must contain the public key. Check in the
   browser console on `/app/`: `pushSupported()` / subscribe from Settings.

Deploy or redeploy the function after changing secrets:

```bash
supabase functions deploy trial-reminders
```

## Supabase steps

1. **Authentication → URL Configuration** — Redirect URLs:
   - `https://bizdash.braxcode.com/app/`
   - `https://bizdash.braxcode.com/app`
   - `http://localhost:8080/app/` for local tests

   The admin site has its own Redirect URL
   (`https://biz-dash-admin.vercel.app/`) in the `BizDash-Admin` repo.

2. **SQL migrations** — run in order if not run yet:
   - `app/supabase/migrations/20261225120000_trial_per_user_isolation.sql`
   - `app/supabase/migrations/20261226090000_notifications_dedupe_realtime.sql`

   More migrations are in `app/supabase/migrations/`. Admin SQL
   (`admin_setup.sql`) is in the `BizDash-Admin` repo.

3. **Edge Function** — deploy `trial-reminders` if you use push notifications.

## Notifications

- New user: welcome message (trial started).
- Trial near the end (3 days or less): one reminder.
- Trial ended: one message.
- Payment confirmed / Premium extended: one payment message.
- Premium ending in 7 days or less, and inactivity: one reminder each.
- `app/supabase/migrations/20261226090000_notifications_dedupe_realtime.sql`
  blocks duplicate messages, merges payment notifications created close
  together, and enables Realtime for live app updates.
- The app checks for plan changes on Realtime, every 20 seconds, and when the
  tab becomes visible again. No reload is needed after an admin confirms a
  payment.
- `reminders.js` skips a local browser notification when push is subscribed,
  so the user gets one message, not two.

## SEO files

- `robots.txt` allows crawling and points to the sitemap.
- `sitemap.xml` lists the landing page and the two legal pages. `/app/` is not
  listed because it needs a login.
- After changing landing content, update `<lastmod>` in `sitemap.xml` and submit
  `https://bizdash.braxcode.com/sitemap.xml` in Google Search Console.
