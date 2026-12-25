# PROGRESS — BizDash (25 Dec 2026)

## Two repos only
- **BizDash-Landing-Page** (this repo): landing page + customer app.
  Served from one link: **https://bizdash.braxcode.com**
  - `/` landing page (root files)
  - `/app/` customer app (`app/`, Vite base `/app/`)
- **BizDash-Admin**: admin panel stays in its own separate repo.

## One site: bizdash.braxcode.com
- The app repo is merged into `app/` here. The old separate app link is gone.
- `scripts/assemble.mjs` copies landing + `app/dist` into `dist/`.
- `vercel.json` installs/builds the app and publishes `dist/` with `/app` rewrites.
- App Supabase URL and anon key have safe public defaults so the build works
  on Vercel without extra env vars.
- Google sign-in returns to `/app/`. Push scope, manifest and receipt links use
  `/app/` on `bizdash.braxcode.com`.

## Stock form (user freedom)
- The two price fields are independent. Typing a base price or pack size fills
  the bigger-unit price only as a suggestion while the user has not typed
  their own price. Clearing one price never clears the other.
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

## Admin panel
- Stays in the separate **BizDash-Admin** repo (its own site/link), unchanged.
- Admin powers kept there: view all businesses, record payment, extend
  Premium, give trial (1–90 days), reset trial, payment history, set free,
  delete business.
- Set `profiles.is_admin = true` for your email (SQL in that repo's README)
  and add its admin URL to Supabase Auth Redirect URLs.

## Checks done
- `npx eslint src` in `app/`: pass.
- `npm run build` in `app/` + `node scripts/assemble.mjs`: pass.
- Browser (Playwright, mocked Supabase session and data) at 320, 375, 768 and
  1280 px: landing, app (all 7 tabs), stock form, Log "Sell in", admin — no
  horizontal overflow. Price independence and live plan update checked.
- Not checked with the real Supabase login (no test credentials).

## Final verification (25 Dec 2026)
- All 82 tracked files from the old BizDash repo are now in `app/` (plus the
  new notifications migration and `app/PROGRESS.md`).
- `app/supabase/migrations/`, `app/supabase/functions/` and
  `app/supabase/verify_handoff.sql` are present on `main`.
- The old BizDash repo is no longer needed; delete it after the new site works.

## Needs you
1. Merge the PR in BizDash-Landing-Page and connect Vercel for
   `bizdash.braxcode.com` to this repo.
2. Add `/app/` Redirect URLs in Supabase Auth.
3. Run `app/supabase/migrations/20261225120000_trial_per_user_isolation.sql`
   then `app/supabase/migrations/20261226090000_notifications_dedupe_realtime.sql`;
   redeploy `trial-reminders`.
4. Keep BizDash-Admin as its own repo/deployment; run its
   `supabase/admin_setup.sql` if not run yet and set your email admin.
5. When landing + app work on bizdash.braxcode.com, delete the old standalone
   BizDash app repo and old app deployment.
