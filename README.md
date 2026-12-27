# BizDash — landing page + customer app

Both are in this repository and served from one link:
**https://bizdash.braxcode.com**

| Path | What it is |
| --- | --- |
| `/` | Landing page (plain HTML/CSS/JS, files at repo root) |
| `/app/` | Customer app (React + Vite, source in `app/`) |
| `/404.html` | Custom "page not found" page (used for every unknown URL) |

The admin panel is **not** in this repo. It lives in its own repo
(`8088-Braxdev/BizDash-Admin`) and its own site:
**https://biz-dash-admin.vercel.app**

## Folder layout

```
index.html, 404.html, style.css, script.js, legal/   landing page + legal pages
sitemap.xml, robots.txt                             search engine files
app/                                                customer app (src/, public/, supabase/)
scripts/assemble.mjs                                copies landing + app build into dist/
vercel.json                                         build, rewrites, security headers/CSP
```

## Build locally

```bash
npm --prefix app ci
npm --prefix app run build     # builds app/dist
npm run build                  # copies landing + app into dist/
python3 -m http.server 8080 --directory dist
# open http://localhost:8080/ and /app/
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
- rewrites `/app` and `/app/*`
- security headers + Content-Security-Policy for every response
- custom 404 page

The Vercel project for `bizdash.braxcode.com` is connected to this repository.
Pushes to `main` deploy the landing page and the app together.

The Supabase URL and anon (publishable) key are public and set as safe defaults
in `app/src/supabaseClient.js`. On Vercel, set:

| Variable | Used by |
| --- | --- |
| `VITE_VAPID_PUBLIC_KEY` | App build (Web Push public key) |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Optional; override the defaults |

## Supabase publishable key — what it is and where it goes

The publishable key (`sb_publishable_...`) replaces the old `anon` key. It is
safe in a browser because Row Level Security still protects every row.

Create it: Supabase Dashboard → **Project Settings → API Keys** →
**Publishable and secret API keys** → **Create new API keys**. Copy the
publishable key only. Never copy the secret key (`sb_secret_...`) into a repo,
a browser file or a `VITE_` variable.

Where the same publishable key goes:

| Place | Name | Where |
| --- | --- | --- |
| Landing site build | `VITE_SUPABASE_ANON_KEY` | Vercel → BizDash project → Environment Variables (Production + Preview), then redeploy |
| Customer app default (optional) | `DEFAULT_SUPABASE_ANON_KEY` | `BizDash` repo → `app/src/supabaseClient.js` |
| Admin site | `SUPABASE_ANON_KEY` | `BizDash-Admin` repo → `config.js` (commit + push to `master`) |

Edge Functions do not need the key pasted anywhere: Supabase injects
`SUPABASE_PUBLISHABLE_KEYS` and `SUPABASE_SECRET_KEYS` on the server. The secret
key stays only in Supabase, never in Git.

## Push notifications

Web Push needs three matching values:

1. **Supabase secrets** for the `trial-reminders` function:
   `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
   (use `mailto:braxtonbruzzzy@gmail.com`).
2. **Vercel env var** `VITE_VAPID_PUBLIC_KEY` with the same public key, set for
   Production and Preview. Redeploy after changing it.
3. **App deployment**: the built JS must contain the public key.

Deploy or redeploy the function after changing secrets:

```bash
supabase functions deploy trial-reminders --no-verify-jwt
```

`--no-verify-jwt` is needed so Supabase Cron can call the function with
`x-cron-secret`. The function checks security itself: scheduled mode requires
`CRON_SECRET` or the service/secret key. The old browser test mode has been
removed.

In the app: **Settings → Push notifications** turns push on for the device.
A real push is sent when a payment is confirmed or when the daily reminder
finds a new notification. There is no test button in the production app.

### Scheduled reminders (cron)

`trial-reminders` must run once a day to create trial/premium/inactivity
reminders. Set a long random `CRON_SECRET` in Supabase secrets:

```bash
supabase secrets set CRON_SECRET=<long-random-string>
```

Then in Supabase **SQL Editor** (needs the `pg_cron` and `pg_net` extensions):

```sql
select vault.create_secret('https://jkymsgtbqwinystowmlh.supabase.co/functions/v1/trial-reminders', 'bizdash_reminders_url');
select vault.create_secret('<CRON_SECRET>', 'bizdash_cron_secret');

select cron.schedule(
  'bizdash-reminders',
  '0 8 * * *',
  $cron$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'bizdash_reminders_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'bizdash_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $cron$
);
```

Check `cron.job_run_details` after a day. The function also sends Web Push for
any new notification that was not pushed yet and removes dead subscriptions.

To make browser notifications arrive right away (not only at the daily run),
run the migration `20261227120000_push_instant_and_trial_stop.sql`. It adds a
trigger that calls `trial-reminders` as soon as a notification is inserted,
using the same Vault secrets (`bizdash_reminders_url`, `bizdash_cron_secret`).
The daily cron stays as a backup. You can also change the cron schedule to
hourly (`'0 * * * *'`) for extra safety.

## Landing visits in the admin panel (Vercel Web Analytics)

The landing page and the app both load Vercel Web Analytics. The admin panel
shows the counts (visitors, page views, daily trend, top pages, countries,
referrers, devices). Vercel does not give visitor names.

1. In Vercel, open the BizDash project → **Analytics** → make sure Web
   Analytics is enabled for Production.
2. In Supabase → **Edge Functions → Secrets**, add:
   - `VERCEL_TOKEN` — a Vercel access token that can read this project
     (Vercel → Account Settings → Tokens).
   - `VERCEL_PROJECT_ID` — the project ID (Vercel → Project → Settings →
     General → Project ID).
   - `VERCEL_TEAM_ID` — only if the project is in a team.
3. Deploy the function:

   ```bash
   supabase functions deploy admin-analytics
   ```

4. Open the admin panel. It calls `admin-analytics` with the admin's session.
   The function checks `bizdash_is_admin()` on the server, so a normal account
   cannot read the numbers. The Vercel token never goes to the browser.

## Feedback email

**Settings → Send feedback** sends the message to
**braxtonbruzzzy@gmail.com** through FormSubmit
(`https://formsubmit.co/ajax/braxtonbruzzzy@gmail.com`). No API key is needed.

- The first email after setup sends an activation link to that Gmail inbox.
  Click it once; after that all feedback arrives by email.
- The dialog shows the thank-you screen at once. The email is delivered in the
  background because FormSubmit can take several seconds. If the send fails
  (offline, relay error), the message stays in a small local queue and is
  retried when the app opens again or the device comes back online.
- Users can also choose **Send on WhatsApp**. This opens a chat with
  `255618811359` and puts the same feedback text in the message box; the user
  presses send in WhatsApp. No WhatsApp API or key is used.
- If email sending fails, the app shows a friendly message and a
  "send with your email app" (`mailto:`) link.
- Messages include the user's message, category, business name and language.
  No secrets or customer data are attached.

## Supabase steps

1. **Authentication → URL Configuration** — Redirect URLs:
   - `https://bizdash.braxcode.com/app/`
   - `https://bizdash.braxcode.com/app`
   - `http://localhost:8080/app/` for local tests

   The admin site has its own Redirect URL
   (`https://biz-dash-admin.vercel.app/`) in the `BizDash-Admin` repo.

2. **SQL migrations** — run in order if not run yet (full list in
   `app/supabase/migrations/`; the latest three are):
   - `20261225120000_trial_per_user_isolation.sql`
   - `20261226090000_notifications_dedupe_realtime.sql`
   - `20261227120000_push_instant_and_trial_stop.sql`

   Admin SQL (`admin_setup.sql`) is in the `BizDash-Admin` repo.

3. **Edge Functions**:
   - `trial-reminders` — push + reminders (secrets above).
   - `ai-insights` — needs at least one AI key:
     `GEMINI_API_KEY`, `GROQ_API_KEY`, `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`
     (see the file header for model env vars).
   - `admin-analytics` — reads landing visit counts for the admin panel;
     needs `VERCEL_TOKEN` and `VERCEL_PROJECT_ID` (see the section above).

   ```bash
   supabase secrets set GEMINI_API_KEY=...
   supabase functions deploy ai-insights --no-verify-jwt
   supabase functions deploy trial-reminders --no-verify-jwt
   supabase functions deploy admin-analytics
   ```

   `ai-insights` checks the user's JWT and Premium status on the server.

## Rotating keys (do this if the repo may have been cloned)

The old pre-launch audit found a legacy `service_role` key in old public
history. Never put a service/secret key in a browser file. Rotate in this
order so nothing breaks:

### 1. Supabase API keys

1. Supabase Dashboard → **Project Settings → API Keys** → create a new
   **publishable** key (`sb_publishable_...`) and a new **secret** key
   (`sb_secret_...`).
2. Landing site: set Vercel env `VITE_SUPABASE_ANON_KEY` to the new
   publishable key → redeploy. (Optional: also update the default in
   `app/src/supabaseClient.js`.)
3. Admin site: replace `SUPABASE_ANON_KEY` in `bizdash-admin/config.js` with
   the new publishable key → commit and push to `master`.
4. Redeploy the Edge Functions (`trial-reminders`, `ai-insights`). Their code
   already reads the new `SUPABASE_PUBLISHABLE_KEYS` / `SUPABASE_SECRET_KEYS`
   variables and falls back to the legacy names.
5. After both sites and push work, **deactivate** the legacy `anon` and
   `service_role` keys in the dashboard. Rotating the legacy JWT secret also
   revokes old legacy tokens, so do it last.

### 2. Web Push (VAPID) keys

```bash
npx web-push generate-vapid-keys
```

1. Vercel (landing project): set `VITE_VAPID_PUBLIC_KEY` to the new public
   key → redeploy.
2. Supabase secrets:
   ```bash
   supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:braxtonbruzzzy@gmail.com
   supabase functions deploy trial-reminders --no-verify-jwt
   ```
3. In the app, each device must turn **Push notifications** off and on again
   (old subscriptions are tied to the old key). Dead subscriptions are removed
   automatically.
4. On a real device, turn **Push notifications** off and on again, then wait
   for a real notification (a confirmed payment or the daily reminder).

### 3. AI and cron secrets

- Rotate the AI provider key(s) in Supabase secrets, then redeploy
  `ai-insights`.
- Rotate `CRON_SECRET` and update the Vault secret `bizdash_cron_secret`.

## Notifications

- New user: welcome message (trial started), in the user's selected language.
- Trial near the end (3 days or less): one reminder.
- Trial ended: one message.
- Payment confirmed / Premium extended: one payment message.
- Premium ending in 7 days or less, and inactivity: one reminder each.
- `20261226090000_notifications_dedupe_realtime.sql` blocks duplicate
  messages, merges payment notifications created close together, and enables
  Realtime for live app updates.
- The app checks for plan changes on Realtime, every 20 seconds, and when the
  tab becomes visible again. No reload is needed after an admin confirms a
  payment.
- `reminders.js` skips a local browser notification when push is subscribed,
  so the user gets one message, not two.

## Security

- Both repos send `X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy`, `Permissions-Policy`, HSTS and a strict CSP
  (`landing/vercel.json` and `bizdash-admin/vercel.json`).
- Admin loads `@supabase/supabase-js@2.116.0` from jsDelivr with a pinned
  version and Subresource Integrity hash.
- No admin code, route or key is in this repo.
- App and admin show friendly messages for errors; setup details stay in
  READMEs/console, not in the UI.
- Customer data is protected by RLS and server-side Premium guards. Admin
  access is decided by `profiles.is_admin` in the database.

## SEO files

- `robots.txt` allows crawling and points to the sitemap.
- `sitemap.xml` lists the landing page and the two legal pages. `/app/` is not
  listed because it needs a login.
- After changing landing content, update `<lastmod>` in `sitemap.xml` and submit
  `https://bizdash.braxcode.com/sitemap.xml` in Google Search Console.
