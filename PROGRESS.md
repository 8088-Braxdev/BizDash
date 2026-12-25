# PROGRESS — BizDash (25 Dec 2026)

## One link for landing + app: bizdash.braxcode.com
- **BizDash-Landing-Page** holds landing + customer app:
  - `/` landing page (root files)
  - `/app/` customer app (`app/`, Vite base `/app/`)
- `scripts/assemble.mjs` copies landing + `app/dist` into `dist/`.
- `vercel.json` installs/builds the app and publishes `dist/`.
- App Supabase URL and anon key have safe public defaults so the build works
  on Vercel without extra env vars.
- Google sign-in returns to `/app/`.
- All 82 tracked files from the old BizDash repo are in `app/` (plus the new
  notifications migration and `app/PROGRESS.md`).
- **Admin is separate** — the admin folder was moved out of this repo. It is
  in `8088-Braxdev/BizDash-Admin` and served from its own site
  (`https://biz-dash-admin.vercel.app`). This repo has no admin files, admin
  build step or `/admin` route.

## Stock form (user freedom)
- The two prices are independent. Typing a base price or pack size fills the
  bigger-unit price only as a suggestion while the user has not typed their
  own price. Clearing a price never clears the other field.
- If only the bigger-unit price is typed, BizDash works out the price per unit.
- Base price has an "optional" note when a bigger unit exists.
- Manual edits (including clearing the bigger-unit price) are kept; BizDash
  does not overwrite them later.
- Stock is optional (empty = 0). Low-stock alert is optional (empty = 5).
- "Sell in" label and chips on the Log screen have clear spacing.
- Product modal scrolls inside the screen on small phones.

## Notifications (one message each, in-app + push)
- `app/supabase/migrations/20261226090000_notifications_dedupe_realtime.sql`:
  welcome notification for new businesses, dedupe guard for exact duplicates,
  payment messages within 15 minutes, trial ending (one per 4 days), trial
  ended (once), Premium ending (once per 7 days); Realtime for `businesses`
  and `notifications`.
- `reminders.js`: no local browser notification when push is subscribed (the
  server push is the only one), so the user does not get two.
- Edge function `trial-reminders` uses the same wording as the database and
  opens `/app/` on click.

## Live updates / speed
- `AppDataContext` subscribes to Realtime updates on the business row, checks
  every 20 seconds while visible, and refreshes on focus/visibility change,
  keeping the same object when nothing changed.
- `NotificationBell` also refreshes on Realtime, every 25 seconds and on focus.
- Plan badge and bell update without reloading after an admin confirms payment.

## Admin panel (separate repo)
- Repo: `8088-Braxdev/BizDash-Admin`; site: `https://biz-dash-admin.vercel.app`.
- The latest admin code (overview, payments, trial controls, in-page confirms)
  is on the admin repo `master` branch.
- Powers: view all businesses, record payment, extend Premium, give trial
  (1–90 days), reset trial, payment history, set free, delete business.
- Access is server-side via `profiles.is_admin`; run `supabase/admin_setup.sql`
  in the admin repo if not run yet and set your email admin.

## Checks
- `npx eslint src` in `app/`: pass.
- `npm run build` in `app/` + `node scripts/assemble.mjs`: pass (landing + app).
- Browser (Playwright, mocked Supabase session and data) at 320, 375, 768 and
  1280 px: landing, app tabs, stock form, Log "Sell in" — no horizontal
  overflow. Price independence and live plan update checked.
- Not checked with the real Supabase login (no test credentials).

## Needs you
1. Redeploy the landing site (`bizdash.braxcode.com`) from `main`.
2. Redeploy the admin site (`biz-dash-admin.vercel.app`) from the admin repo
   `master`, and add `https://biz-dash-admin.vercel.app/` to Supabase Auth
   Redirect URLs.
3. Run `app/supabase/migrations/20261225120000_trial_per_user_isolation.sql`
   then `app/supabase/migrations/20261226090000_notifications_dedupe_realtime.sql`;
   redeploy `trial-reminders`.
4. Run `supabase/admin_setup.sql` from the admin repo if not run yet and make
   your email admin.
5. When everything works, delete the old BizDash repo and old app deployment.
