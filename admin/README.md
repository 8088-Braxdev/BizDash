# BizDash Admin

Admin panel for BizDash. It is served at `/admin/` on the main site
`https://bizdash.braxcode.com` from the landing repository.

The customer app has no admin route, admin link or admin code. Every admin
action lives here.

## Features

- Google sign-in; access is checked on the server with `profiles.is_admin`.
- Summary cards: all businesses, new in the last 7 days, Premium, trial
  running, trial ending soon, expired trial, free, and money collected this
  month.
- Search by business name, owner name, owner email or business type.
- Filter: all / premium / trial / trial ending soon / expired / free.
- Per business card shows: type, currency, join date, last seen, products,
  transactions, customers, sales total, expenses total, trial start/end and
  length, Premium expiry, total collected, payments count, paid this month
  and last payment.
- Per business actions:
  - Record payment (plans: 1 month, 3 months, 6 months, 1 year).
  - Extend paid Premium by 30 / 90 / 365 days.
  - Give a free trial of 1–90 days starting now.
  - Reset the trial to 7 days from now.
  - View payment history (last 50 payments).
  - Set free (remove paid Premium, emergency/refund override).
  - Delete the business permanently (with an in-page confirm dialog).

No build step and no npm packages. The files are plain HTML, CSS and JS.

## Files

- `index.html` — screens, modals and markup.
- `style.css` — dark desktop-first admin design.
- `app.js` — session check, data loading, actions.
- `config.js` — Supabase URL and **anon (public)** key only.
- `supabase/admin_setup.sql` — admin flag, guard and admin RPCs.
- `logo.png` — BizDash logo.

## Security

- Only the Supabase **anon** key is in the browser (`config.js`). Never put the
  `service_role` key in any file here.
- The old hard-coded `ADMIN_UID` check was removed. Access is enforced by the
  database: `profiles.is_admin`, plus RPCs that check `bizdash_is_admin()`.
- A normal signed-in browser cannot set `profiles.is_admin` (trigger guard) and
  cannot change premium or trial fields directly (main BizDash migration guard).
- The **Record payment** button calls the existing `public.record_payment` RPC
  in your Supabase project. If that RPC checks only one fixed UID, update it to
  check `public.bizdash_is_admin()` so all admins can record payments.
- Legacy Supabase keys that leaked in old Git history must be rotated in the
  Supabase dashboard. Rotate them; do not reuse them here.

## Setup (one time)

1. In the **BizDash-Landing-Page** repo, apply the migration
   `app/supabase/migrations/20261225120000_trial_per_user_isolation.sql` (it
   needs earlier migrations too). It adds `businesses.trial_days`, starts each
   new business trial on its own join date, and keeps RLS on.
2. In the same Supabase project, open **SQL Editor** and run the whole file
   `admin/supabase/admin_setup.sql`.
3. Make yourself admin (replace the email):

   ```sql
   update public.profiles set is_admin = true
   where id = (select id from auth.users where email = 'you@example.com');
   ```

4. In Supabase **Authentication → URL Configuration**, add
   `https://bizdash.braxcode.com/admin/` (and
   `http://localhost:8080/admin/` for local tests) to **Redirect URLs**.
   Google sign-in must be enabled for the project.
5. Check `config.js` has the same Supabase URL and anon key as the BizDash app.
6. Deploy with the main site: `vercel.json` publishes `dist/` with `admin/`
   included (`node scripts/assemble.mjs` copies it).

Local test:

```bash
npm --prefix app ci && npm --prefix app run build && npm run build
python3 -m http.server 8080 --directory dist
# open http://localhost:8080/admin/
```

## Database functions used

Defined in `supabase/admin_setup.sql`:

| Action | RPC |
| --- | --- |
| Load businesses | `bizdash_admin_overview` |
| Extend Premium by N days | `bizdash_admin_extend_plan(p_business_id, p_days)` |
| Reset trial to 7 days | `bizdash_admin_reset_trial(p_business_id)` |
| Give a trial of N days | `bizdash_admin_set_trial(p_business_id, p_days)` |
| Remove paid Premium | `bizdash_admin_set_free(p_business_id)` |
| Delete business | `bizdash_admin_delete_business(p_business_id)` |
| Payment history | `bizdash_admin_payments(p_business_id)` |

Existing RPCs from your Supabase project:

- `record_payment(p_business_id, p_amount, p_plan)` — **Record payment**
  button. Keep its payment ledger, receipt and notification logic in the
  database.
- `get_admin_dashboard()` — optional. If it exists, the panel uses it to fill
  any missing last-payment fields. The panel works without it.

## Notes

- "Reset trial" starts a new 7-day trial from now. It does not remove paid
  Premium.
- "Give trial" starts a trial of N days from now (1–90). It does not remove
  paid Premium.
- "Set free" removes paid Premium and clears the expiry date; the business
  keeps the normal free plan (or active trial if it still has one).
- Delete removes the business row; child tables cascade where their foreign
  keys define `ON DELETE CASCADE`.
