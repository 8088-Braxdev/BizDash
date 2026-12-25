# PROGRESS — BizDash (25 Dec 2026)

## One repo, one site: bizdash.braxcode.com
- Landing repo now contains everything:
  - `/` landing page (root files)
  - `/app/` customer app (`app/`, Vite base `/app/`)
  - `/admin/` admin panel (`admin/`)
- `scripts/assemble.mjs` copies landing + `app/dist` + admin into `dist/`.
- `vercel.json` installs/builds the app and publishes `dist/`.
- Removed the old app URL from receipts, app meta tags and landing buttons.
- App Supabase config has safe public defaults so the build works on Vercel.
- Auth redirect after Google sign-in goes to `/app/`.

## Stock form (user freedom)
- The two price fields are independent. Typing a base price or pack size fills
  the bigger-unit price only as a suggestion while the user has not typed their
  own price. Clearing one price never clears the other.
- If only the bigger-unit price is typed, BizDash works out the price per unit.
- Stock is optional (empty = 0). Low-stock alert is optional (empty = 5).
- Bigger-unit price is optional on save (price per unit x pack size is used).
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
  keeping the same object when nothing changed (no extra screen reloads).
- `NotificationBell` also refreshes on Realtime, every 25 seconds and on focus.
- Verified with a mocked session in the browser: plan badge changed from
  Premium to Free and the bell updated without reloading.

## Admin access
- Admin panel is in the same repo at `/admin/`, same Supabase login.
- Existing full powers kept: view all businesses, record payment, extend
  Premium, give trial (1–90 days), reset trial, payment history, set free,
  delete business.
- Set `profiles.is_admin = true` for your email and add `/admin/` to Supabase
  Auth Redirect URLs (see README).

## Checks done
- `npx eslint src` in `app/`: pass.
- `npm run build` in `app/` + `node scripts/assemble.mjs`: pass.
- Browser (Playwright, mocked Supabase session and data) at 320, 375, 768 and
  1280 px: landing, app (all 7 tabs), stock form, Log "Sell in", admin — no
  horizontal overflow. Price independence and live plan update checked.
- Not checked with the real Supabase login (no test credentials).

## Needs you
1. Merge the PR in BizDash-Landing-Page and connect Vercel for
   `bizdash.braxcode.com` to this repo.
2. Add `/app/` and `/admin/` Redirect URLs in Supabase Auth.
3. Run `20261226090000_notifications_dedupe_realtime.sql`, then
   `admin/supabase/admin_setup.sql`; redeploy `trial-reminders`.
4. Make your email admin (SQL in README).
5. When everything works on bizdash.braxcode.com, delete the old BizDash repo
   and old app deployment.
