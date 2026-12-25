# BizDash — landing + customer app (one site)

This repository holds the BizDash landing page and the customer app. Both are
served from one link: **https://bizdash.braxcode.com**

| Path | What it is |
| --- | --- |
| `/` | Landing page (plain HTML/CSS/JS) |
| `/app/` | Customer app (React + Vite, source in `app/`) |

There are two BizDash repos in total:
- **BizDash-Landing-Page** (this repo) — landing + app.
- **BizDash-Admin** — admin panel, kept separate with its own deployment.

The old standalone app repo is no longer needed after this site is live.

## Build locally

```bash
npm --prefix app ci
npm --prefix app run build     # builds app/dist
npm run build                  # copies landing + app into dist/
python3 -m http.server 8080 --directory dist
# open http://localhost:8080/ and http://localhost:8080/app/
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
- rewrites `/app` and `/app/*` to the app's `index.html`

Connect the Vercel project for `bizdash.braxcode.com` to this repository.
The Supabase URL and anon key are public and already set as safe defaults in
`app/src/supabaseClient.js`, so the build works without extra env vars. If you
prefer env vars on Vercel, set `VITE_SUPABASE_URL` and
`VITE_SUPABASE_ANON_KEY`; they override the defaults.

## Supabase steps after deploy

1. **Authentication → URL Configuration** — add Redirect URLs:
   - `https://bizdash.braxcode.com/app/`
   - `https://bizdash.braxcode.com/app` (if Vercel redirects)
   - `http://localhost:8080/app/` for local tests
   (Remove old app/landing URLs after the old sites are retired.)

2. **SQL migrations** — run in order if not run yet:
   - `app/supabase/migrations/20261225120000_trial_per_user_isolation.sql`
   - `app/supabase/migrations/20261226090000_notifications_dedupe_realtime.sql`

3. **Edge Function** — deploy the updated sender if you use push notifications:

   ```bash
   supabase functions deploy trial-reminders
   ```

   It now sends links to `/app/` and uses the same message wording as the
   database, so a reminder is not created twice.

The admin panel stays in the separate **BizDash-Admin** repo. Run its
`supabase/admin_setup.sql` and make your Google account an admin there if not
done yet.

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
