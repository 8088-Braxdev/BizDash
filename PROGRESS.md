# PROGRESS — BizDash (25 Dec 2026)

## One link for landing + app: bizdash.braxcode.com
- **BizDash** holds landing + customer app:
  - `/` landing page (root files)
  - `/app/` customer app (`app/`, Vite base `/app/`)
- `scripts/assemble.mjs` copies landing + `app/dist` into `dist/`.
- `vercel.json` installs/builds the app and publishes `dist/`.
- Admin is separate: `8088-Braxdev/BizDash-Admin` →
  `https://biz-dash-admin.vercel.app`. This repo has no admin files, admin
  build step or `/admin` route.
- Live checks: `/` 200, `/app/` 200, `/admin` 404, `/sitemap.xml` 200
  (`application/xml`).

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
- `reminders.js`: no local browser notification when push is subscribed.
- Edge function `trial-reminders` uses the same wording as the database and
  opens `/app/` on click.
- Web Push uses VAPID keys: private key in Supabase secrets, public key in
  Vercel env `VITE_VAPID_PUBLIC_KEY`. The live app build already contains the
  new public key.

## Live updates / speed
- `AppDataContext` subscribes to Realtime updates on the business row, checks
  every 20 seconds while visible, and refreshes on focus/visibility change.
- `NotificationBell` also refreshes on Realtime, every 25 seconds and on focus.
- Plan badge and bell update without reloading after an admin confirms payment.

## Admin panel (separate repo)
- Repo: `8088-Braxdev/BizDash-Admin`; site: `https://biz-dash-admin.vercel.app`.
- Live files on the admin site match the admin repo (`master`).
- Supabase has the admin RPCs: `bizdash_admin_overview` answers
  "Admin access required" without an admin session, as expected. The admin
  `config.js` uses the same Supabase URL and anon key as the app.
- Access is server-side via `profiles.is_admin`. Sign in at the admin site to
  confirm your account is admin.

## SEO / sitemap (25 Dec 2026)
- Google Search Console (last 3 months, to 23 Dec 2026): 2 clicks, 32
  impressions, 2 queries with traffic (`bizdash`, `go/bizdash`). All three
  sitemap pages are known to Google: `/` (32 impressions), terms (1), privacy
  (1). Sitemap fetch works (200, XML, Googlebot allowed) and `robots.txt`
  points to it.
- `sitemap.xml` updated: home `lastmod` = 2026-12-25.
- `index.html` now links to the sitemap.
- Traffic is low because the site is new and the landing text is English only;
  adding Swahili content is the next SEO step.

## Checks
- `npx eslint src` in `app/`: pass.
- `npm run build` in `app/` + `node scripts/assemble.mjs`: pass.
- Sitemap XML parsed: valid, 3 URLs; each URL returns 200.
- Browser (Playwright, mocked Supabase session and data) at 320, 375, 768 and
  1280 px: no horizontal overflow. Not checked with a real Supabase login.

## Needs you
1. In Google Search Console, resubmit
   `https://bizdash.braxcode.com/sitemap.xml` (Sitemaps → Add/test).
2. In Supabase secrets, confirm `VAPID_PUBLIC_KEY` matches Vercel's
   `VITE_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` is from the new key pair;
   redeploy `trial-reminders` if you changed them.
3. Run `app/supabase/migrations/20261226090000_notifications_dedupe_realtime.sql`
   if not run yet.
4. Sign in at `https://biz-dash-admin.vercel.app` to confirm your account is
   admin and add `https://bizdash.braxcode.com/app/` to Supabase Auth Redirect
   URLs if not done.
