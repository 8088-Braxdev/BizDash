# PROGRESS — BizDash (26 Dec 2026)

## Links
- Landing + customer app: **https://bizdash.braxcode.com** (`/` and `/app/`) — this repo.
- Admin panel: **https://biz-dash-admin.vercel.app** — repo `8088-Braxdev/BizDash-Admin` (no admin code here).

## Trial answer
Yes. Every new user gets the 7-day trial automatically. A database trigger
(`businesses_trial_on_insert`) sets `trial_started_at = now()` and
`trial_days = 7` on insert. `app/src/plan.js` treats the first 7 days as
Premium access. Admin can reset the trial or give 1–90 days.

## Done in the final review (26 Dec 2026)
- **Feedback email / WhatsApp:** Settings → Send feedback posts to
  `https://formsubmit.co/ajax/braxtonbruzzzy@gmail.com` (FormSubmit AJAX, no
  key) or opens a WhatsApp chat with `255618811359` with the same text.
  Sending/sent/error states + `mailto:` fallback. First real email send
  triggers an activation email to that Gmail inbox — click the link once.
- **Friendly messages:** raw technical errors removed from every app screen
  (Log, Inventory, People, Receipts, Debts, Dashboard, Activity, AI, Settings,
  feedback) and from the admin panel. Swahili + English strings added.
- **Push notifications:** Settings turns push on/off for the device. The
  production app has no test button; real pushes come from confirmed payments
  and the daily reminder function. Edge Functions read
  `SUPABASE_PUBLISHABLE_KEYS` / `SUPABASE_SECRET_KEYS` with legacy fallback.
  Cron header check uses constant-time compare. The old test mode was removed
  from `trial-reminders`.
- **Legal pages:** Privacy and Terms updated (26 Dec 2026): what the app stores,
  who can see it, AI providers, feedback by email/FormSubmit, contact email.
- **404 pages:** custom `404.html` in both repos (bilingual landing version,
  admin version); included in `scripts/assemble.mjs`.
- **Security:** strict CSP + HSTS/frame/referrer/permissions headers in both
  `vercel.json` files; admin pins `@supabase/supabase-js@2.116.0` with SRI;
  admin 404 styles moved to `style.css` (CSP-safe); admin escapes all business
  text; no service key in any browser file.
- **READMEs / PROGRESS:** cleaned and updated with setup, push, cron, key
  rotation, publishable key placement and feedback steps.
- **Design/copy + motion:** landing moved to the neutral palette (no gradients,
  glow, glass cards or empty Reviews section), plain feature/pricing columns,
  shorter copy and masked hero reveal. App keeps one solid brand color; added
  motion tokens, toast check pulse, modal backdrop blur + entry, blur/scale tab
  icon, 44px targets and reduced-motion support. Admin body glow removed.
- **Tests (local build + Playwright with mocked Supabase):**
  - Landing `/`, `/legal/terms.html`, `/legal/privacy.html` → 200; unknown URL
    → 404 with custom page; no overflow at 320/375/414/768/1024/1280.
  - App screens (Swahili, Premium mock): Dashboard, Log, Stock, Debts, People,
    Receipts, Invoices, Stats, Settings, Activity, notification bell, plan
    panel, product modal, feedback dialog, language/onboarding/auth — no
    horizontal overflow at 320–1280; real data rendered from mock.
  - Feedback: empty validation, failure message + `mailto:` link to
    `braxtonbruzzzy@gmail.com`, success screen.
  - Admin: login screen, mocked admin session (3 businesses, 8 stat cards),
    404, payment/trial/history modals — no overflow at 320–1280; SRI CDN script
    loads under CSP; injected HTML in business name shown as text (XSS-safe).
  - Lint, app build, assemble and `node --check app.js` pass.
  - Not verified: real Supabase login/dashboard, real push delivery, real
    FormSubmit activation, migrations/RPCs, Google sign-in.

## Earlier work (kept)
- Stock form (independent prices, optional bigger unit, stock value), manual
  edits preserved.
- Notifications: one message each, dedupe + Realtime migration
  `20261226090000_notifications_dedupe_realtime.sql`; welcome/payment triggers.
- Live plan updates via Realtime + 20s check + focus refresh; `reminders.js`
  skips local notification when push is subscribed.
- Premium gating, offline rules, Stats + AI advisor, Swahili/English, guided
  tour, desktop layout, admin moved to its own repo.
- SEO: sitemap (3 URLs, `lastmod` updated), robots, GSC resubmit still yours.

## Needs you (Supabase / Vercel dashboard — not possible from here)
1. **Run migrations** in SQL Editor if not run yet:
   `20261225120000_trial_per_user_isolation.sql`,
   `20261226090000_notifications_dedupe_realtime.sql` (and any earlier one you
   skipped). Confirm `profiles.is_admin = true` for your account.
2. **Activate feedback email:** send one feedback from the live app, open
   `braxtonbruzzzy@gmail.com`, click the FormSubmit activation link once.
3. **Push:** confirm Supabase secrets `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
   `VAPID_SUBJECT` and Vercel `VITE_VAPID_PUBLIC_KEY` match. Deploy functions:
   `supabase functions deploy trial-reminders --no-verify-jwt` and
   `supabase functions deploy ai-insights --no-verify-jwt`.
4. **Cron:** set `CRON_SECRET` secret and schedule the daily call
   (`x-cron-secret` header) — SQL snippet is in `README.md`.
5. **AI key:** at least one of `GEMINI_API_KEY`, `GROQ_API_KEY`,
   `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` in Supabase secrets.
6. **Rotate keys** (old legacy service_role key was in old public history):
   the new publishable key is now in `app/src/supabaseClient.js` and admin
   `config.js`. Make sure Vercel `VITE_SUPABASE_ANON_KEY` matches it (or remove
   the variable so the default is used), redeploy functions, then deactivate
   legacy keys. VAPID was already rotated. Full steps: `README.md` →
   "Rotating keys".
7. **Auth:** Redirect URLs include `https://bizdash.braxcode.com/app/` and the
   admin URL; Google sign-in enabled.
8. **SEO:** resubmit `https://bizdash.braxcode.com/sitemap.xml` in Search
   Console.
