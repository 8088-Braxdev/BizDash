# PROGRESS — BizDash (session 26 Dec 2026)

## Session 26 Dec 2026 — final review
- Feedback dialog sends to `braxtonbruzzzy@gmail.com` via FormSubmit AJAX
  (fallback `mailto:` link; first send needs one activation click in Gmail).
- All raw technical errors replaced with friendly Swahili/English messages.
- Settings: push on/off + friendly push/backup messages; the test notification
  button was removed for production. New business insert saves the chosen
  `language`.
- Edge functions (`trial-reminders`, `ai-insights`) prefer the new Supabase
  `SUPABASE_PUBLISHABLE_KEYS` / `SUPABASE_SECRET_KEYS` env values with legacy
  fallback; constant-time cron secret compare.
- Privacy & Terms updated (26 Dec 2026). Custom 404 page + CSP/security
  headers on the landing site. READMEs updated with key rotation, publishable
  key placement, cron and push setup steps.
- Design/motion polish: remaining AI-style gradients removed from the AI
  panel/badge/skeleton; toast checkmark pulse, modal backdrop blur + short
  enter animation, blur/scale tab icon transition, 44px hit targets, motion
  tokens (90ms/160ms), and reduced-motion support kept.
- Checks: lint, build, assemble pass; Playwright with mocked Supabase at
  320/375/414/768/1024/1280 on all app screens — no overflow. Not checked with
  a real Supabase login or real push delivery. See root `PROGRESS.md`.

## Session 25 Dec 2026 — stock form, per-user trial, stronger admin
- Stock form rebuilt: pick selling unit -> pick counting unit (selling unit or a
  bigger unit like Carton) -> enter pack size with popular presets (6/12/24/30)
  -> enter stock in the counting unit -> linked prices for both units -> live
  stock value (expected money from the stock). Low-stock alert stays in the
  selling unit. Custom units via "Other". Bigger unit is optional, so a user who
  does not know how many pieces are inside can count in the unit they know.
- Units follow Tanzanian shops: Piece, Bottle, Packet, Sachet, Cup, Kilogram,
  Litre, Dozen, Pair, Tray, Carton, Box, Sack, Bucket + Other.
- New migration `20261225120000_trial_per_user_isolation.sql`:
  every new business starts its own trial on insert (server trigger),
  old shared-trial rows get their own join date, `businesses.trial_days`
  (admin can give 1–90 days), Premium helper + trial reminder use trial_days,
  RLS kept on with strict fallback own-data policies for core tables.
- `src/plan.js` reads trial_days; `trial-reminders` edge function does too
  (falls back to 7 days on older databases).
- Admin repo: richer overview (joined, last seen, sales/expenses, customers,
  collected, paid this month, trial length) + new RPCs
  `bizdash_admin_set_trial` and `bizdash_admin_payments`; in-page confirm
  dialog; Give trial (1–90 days) and Payments history modals.
- Not viewed in a browser (no test login). Lint + build pass; admin app.js
  syntax check passes.

## Current status
Big feature branch on top of handoff-complete: 7-day free trial + Premium
gating, richer Stats with AI advisor, Swahili/English language flow, offline
rules, VAPID push notifications, guided app tour and desktop layout. The admin
panel lives in its own repo (BizDash-Admin).

## Done
- [x] 7-day free trial for every business (`businesses.trial_started_at`,
      7-day access in `src/plan.js` and in the DB helper
      `bizdash_has_premium_access`).
- [x] Premium gating: Debts, People (customers/suppliers/staff), Receipts,
      Invoices, full Stats and AI need Premium after the trial. Free forever:
      logging sales and expenses, stock (10 products after trial) and the
      dashboard basics.
- [x] Server-side Premium guard triggers on premium tables + product limit
      and trial/premium fields protected from browser writes.
- [x] Offline rules: free accounts can only log sales/expenses offline.
      Trial/Premium users get offline cache on Dashboard, Stock, Debts,
      Receipts, People, Activity, Notifications and Stats. Business/profile
      are cached so offline logging works after a reload.
- [x] Stats screen rebuilt: 7/30/90-day periods, 4 KPI cards with previous
      period comparison, sales vs expenses chart (SVG), average daily profit,
      best day, top products, payment methods + AI advisor panel.
- [x] AI advisor UI + `supabase/functions/ai-insights` (checks Premium on the
      server; supports GEMINI_API_KEY or OPENAI_API_KEY).
- [x] Settings: plan card shows trial/premium/expiry, renewal notice under the
      button (fixed missing 7-day expiry notice), push notifications toggle,
      language switch, app tour replay.
- [x] Swahili + English: language chooser before setup card, switch in
      Settings, all new screens translated; core screens translated.
- [x] VAPID Web Push: `public/sw.js`, `src/push.js`, `push_subscriptions`
      table, `supabase/functions/trial-reminders` sender (VAPID secrets).
- [x] Guided app tour (`src/components/AppTour.jsx`), auto-start once, replay
      from Settings.
- [x] Desktop/PC layout: sidebar navigation, wide work area, two-column
      dashboard/settings/stats, split auth/onboarding. Mobile layout kept.
- [x] Admin panel moved out of this app to the separate BizDash-Admin repo
      (own login, `profiles.is_admin`, RPCs in `supabase/admin_setup.sql`).
      This app has no admin route, link, styles or SQL admin flag.
- [x] Migration `supabase/migrations/20261223120000_trial_premium_push.sql`.

## Needs you (keys / dashboard steps — see root README.md for full steps)
1. Run the new SQL migration in Supabase SQL Editor.
2. Admin: run `supabase/admin_setup.sql` from the BizDash-Admin repo,
   then make yourself admin:
   `update public.profiles set is_admin = true where id = (select id from auth.users where email = 'YOUR_EMAIL');`
3. AI key: `supabase secrets set GEMINI_API_KEY=...` (or `OPENAI_API_KEY=...`),
   then `supabase functions deploy ai-insights`.
4. VAPID: generate a key pair (`npx web-push generate-vapid-keys`), add
   `VITE_VAPID_PUBLIC_KEY` to the hosting env (rebuild), add
   `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET` to
   Supabase Edge Function secrets, deploy `trial-reminders`, and schedule a
   daily cron POST to it with `x-cron-secret`.
5. Existing Supabase key rotation from the pre-launch audit is still required.

## Not verified here
- UI was not viewed in a browser with a real Supabase session.
- SQL migration and Edge Functions were not executed (no Supabase/Deno here).
- Push delivery needs the VAPID keys and a real device.
- AI answers need the AI key + deployed function.

## Decisions made (do not re-debate)
- Trial = `trial_started_at + 7 days`; existing businesses start their trial
  when the migration runs (one time, not reset on reload).
- Trial counts as Premium access (all Premium features + offline unlocked).
- Admin lives only in the BizDash-Admin repo; access is decided by
  `profiles.is_admin` on the server, never by a browser password or UID.
- No new client libraries were added (charts are plain SVG; web-push is used
  only inside the Edge Function).
