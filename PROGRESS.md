# PROGRESS — BizDash (25 Dec 2026)

## One repo, one site: bizdash.braxcode.com
- **BizDash-Landing-Page** now holds everything:
  - `/` landing page (root files)
  - `/app/` customer app (`app/`, Vite base `/app/`)
  - `/admin/` admin panel (`admin/`, full admin powers)
- `scripts/assemble.mjs` copies landing + `app/dist` + admin into `dist/`.
- `vercel.json` installs/builds the app and publishes `dist/`.
- App Supabase URL and anon key have safe public defaults so the build works
  on Vercel without extra env vars.
- Google sign-in returns to `/app/`; admin sign-in returns to `/admin/`.
- All 82 tracked files from the old BizDash repo are in `app/` (plus the new
  notifications migration and `app/PROGRESS.md`).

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

## Admin panel
- Served at `/admin/` on the same link (source in `admin/`).
- Powers: view all businesses, record payment, extend Premium, give trial
  (1–90 days), reset trial, payment history, set free, delete business.
- Access is server-side via `profiles.is_admin`; run `admin/supabase/admin_setup.sql`
  if not run yet and set your email admin (SQL in README).

## Checks
- `npx eslint src` in `app/`: pass.
- `npm run build` in `app/` + `node scripts/assemble.mjs`: pass (landing + app + admin).
- Browser (Playwright, mocked Supabase session and data) at 320, 375, 768 and
  1280 px: landing, app tabs, stock form, Log "Sell in", admin — no horizontal
  overflow. Price independence and live plan update checked.
- Not checked with the real Supabase login (no test credentials).

## Needs you
1. Connect Vercel for `bizdash.braxcode.com` to this repo (or redeploy `main`).
2. Add `/app/` and `/admin/` Redirect URLs in Supabase Auth.
3. Run `app/supabase/migrations/20261225120000_trial_per_user_isolation.sql`
   then `app/supabase/migrations/20261226090000_notifications_dedupe_realtime.sql`;
   redeploy `trial-reminders`.
4. Run `admin/supabase/admin_setup.sql` if not run yet and make your email admin.
5. When everything works, delete the old BizDash repo and old app deployment.
