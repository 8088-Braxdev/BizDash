# BizDash — one site (landing + app + admin)

Everything for BizDash lives in this one repository and is served from one
domain: **https://bizdash.braxcode.com**

| Path | What it is |
| --- | --- |
| `/` | Landing page (plain HTML/CSS/JS) |
| `/app/` | Customer app (React + Vite, source in `app/`) |
| `/admin/` | Admin panel (plain HTML/CSS/JS, source in `admin/`) |

The old separate repos (`BizDash`, `BizDash-Admin`, `BizDash-Landing-Page`)
are no longer needed for hosting.

## Build locally

```bash
npm --prefix app ci
npm --prefix app run build     # builds app/dist
npm run build                  # copies landing + app + admin into dist/
python3 -m http.server 8080 --directory dist
# open http://localhost:8080/ , /app/ , /admin/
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
   - `https://bizdash.braxcode.com/admin/`
   - `http://localhost:8080/app/` and `http://localhost:8080/admin/` for local tests
   (`https://bizdash-site.braxcode.com` can be removed after the old site is retired.)

2. **SQL migrations** — run in order if not run yet:
   - `app/supabase/migrations/20261225120000_trial_per_user_isolation.sql`
   - `app/supabase/migrations/20261226090000_notifications_dedupe_realtime.sql`
   - `admin/supabase/admin_setup.sql`

3. **Admin access** — make your Google account an admin, then open
   `https://bizdash.braxcode.com/admin/`:

   ```sql
   update public.profiles set is_admin = true
   where id = (select id from auth.users where email = 'you@example.com');
   ```

4. **Edge Function** — deploy the updated sender if you use push notifications:

   ```bash
   supabase functions deploy trial-reminders
   ```

   It now sends links to `/app/` and uses the same message wording as the
   database, so a reminder is not created twice.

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
