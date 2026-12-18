# Onedesk Premium: setup

Premium locks **Meetings**, **Tickets** and the **Excel features**:

- Excel import and export, and Share as Excel
- tables linked to Excel files (on the PC and online)
- the Excel panel

People pay monthly or yearly through Razorpay. One **super admin** account always has Premium. It gets an **Admin**
page where it sets the prices and gives or removes Premium for any account.

Until step 1 is done, the app stays fully open, as before. A build without the cloud (no `VITE_SUPABASE_*`) is always
fully open too.

The Razorpay secrets live only on Supabase, as function secrets. Never put them in `.env.local` or the repo.

## 1. Database

Run `supabase/schema.sql` again in the Supabase SQL editor; it is safe to re-run. Then make yourself the super admin.
There can only ever be one:

```sql
insert into public.onedesk_admins (user_id) select id from auth.users where email = 'YOUR SIGN-IN EMAIL';
```

To hand the admin role to another account later:

```sql
update public.onedesk_admins set user_id = (select id from auth.users where email = 'NEW EMAIL');
```

The starting prices are ₹99 a month and ₹999 a year. Change them in the app, on the Admin page.

## 2. Razorpay

1. Make a Razorpay account and stay in **Test mode** until everything works.
2. Go to **Account & Settings › API Keys** and generate a key. You get a Key ID (`rzp_test_…`) and a Key Secret.
3. Make sure **Subscriptions** is enabled for the account. Razorpay may ask you to activate it.

## 3. Server functions

Install the Supabase CLI. Then, in `~/Projects/daily-planner`:

```powershell
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase secrets set RAZORPAY_KEY_ID=rzp_test_xxx RAZORPAY_KEY_SECRET=6YMd63iuDHbCc1qLNuFkcwT8 RAZORPAY_WEBHOOK_SECRET=choose-a-long-random-text
supabase functions deploy premium
supabase functions deploy razorpay-webhook --no-verify-jwt
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are given to the functions by Supabase itself.

## 4. Webhook

This is how renewals, failed payments and cancellations reach Onedesk.

1. In Razorpay, go to **Account & Settings › Webhooks › Add new webhook**.
2. Set the URL to `https://YOUR_PROJECT_REF.supabase.co/functions/v1/razorpay-webhook`.
3. Set the Secret to the same text as `RAZORPAY_WEBHOOK_SECRET`.
4. Tick these events:
   - `subscription.activated`
   - `subscription.charged`
   - `subscription.pending`
   - `subscription.halted`
   - `subscription.cancelled`
   - `subscription.completed`
   - `subscription.paused`
   - `subscription.resumed`

## 5. Try it in test mode

1. Sign in with a second email. Meetings, Tickets and the Excel features show the Premium crown.
2. Open **Get Premium** and pay with a Razorpay test card or test UPI (`success@razorpay`). Premium unlocks straight away.
3. Settings › Premium shows the renewal date. **Stop renewing** keeps Premium until that date.
4. Sign in as the admin. On **Admin**, change a price, and give or remove Premium for the second email.

## 6. Go live

1. In Razorpay, switch to **Live mode** and generate live keys.
2. Set the live keys and a new webhook secret with `supabase secrets set …`.
3. Add the same webhook in Live mode.
4. Prices set on the Admin page carry over. Razorpay plans are made automatically the first time someone subscribes at a
   price.

## How it works

- `onedesk_premium` has one row per account: `pending`, `active`, `cancelling`, `granted` or `ended`, plus an end date.
  Devices can only read their own row. Only the server functions, which use the service key, and the admin functions
  can change it.
- The `premium` function:
  - `subscribe` makes the Razorpay plan for the current price, if it isn't made yet, and starts a subscription.
  - `verify` checks the payment signature and turns Premium on.
  - `cancel` stops renewing at the end of the paid period.
- `razorpay-webhook` checks Razorpay's signature on every call, then keeps the row in step.
- The app asks `onedesk_my_premium()` when it starts, when someone signs in, and whenever it comes back to the front.
  It keeps the last answer for when it is offline.
- Removing Premium from someone who pays ends it in Onedesk, but the subscription keeps charging. Cancel it in the
  Razorpay dashboard too.
