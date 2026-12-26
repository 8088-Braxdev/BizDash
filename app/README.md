# BizDash customer app

React + Vite web app for small shop owners in Tanzania. It records sales and
expenses, tracks stock and customer debts, and shows daily profit.

Live at: **https://bizdash.braxcode.com/app/**

## Run locally

```bash
npm ci
npm run dev       # http://localhost:5173/app/
npm run build     # output: dist/
npm run lint
```

Or build the full site (landing + app) from the repo root:

```bash
npm run build
```

## Layout

- `src/screens/` — Dashboard, Log, Analytics, Inventory, Debts, People,
  Receipts, Activity, Settings, Auth, Onboarding, Language, Splash
- `src/components/` — shared UI (notification bell, dialogs, gates, tour)
- `src/context/` — app data and UI state
- `src/hooks/` — active business, online status, profile
- `src/plan.js` — free, trial and Premium rules
- `src/push.js`, `src/reminders.js` — Web Push and reminders
- `public/` — icons, manifest, service worker
- `supabase/migrations/` — database migrations
- `supabase/functions/` — edge functions `trial-reminders` and `ai-insights`

## Configuration

The Supabase URL and anon (publishable) key have public defaults in
`src/supabaseClient.js`. On Vercel, set `VITE_SUPABASE_URL` and
`VITE_SUPABASE_ANON_KEY` to the new publishable key (`sb_publishable_...`).
Never put a secret key (`sb_secret_...`) in a `VITE_` variable. Full table:
root `README.md` → "Supabase publishable key".

Web Push needs `VITE_VAPID_PUBLIC_KEY` at build time. The matching private key
and `VAPID_SUBJECT` go in Supabase secrets for `trial-reminders`. Users turn
push on in **Settings → Push notifications**. Real pushes arrive for confirmed
payments and daily reminders; the app has no test button.

Feedback in Settings is emailed to `braxtonbruzzzy@gmail.com` through
FormSubmit (no API key; first send needs one activation click in that inbox).

Errors in the UI are short and friendly; setup details stay in the READMEs.

See the root `README.md` for deploy, migrations, push/cron, key rotation and
Redirect URL steps.
