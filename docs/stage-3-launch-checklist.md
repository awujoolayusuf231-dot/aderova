# Aderova Pulse — Stage 3 launch checklist

This checklist is the final validation gate for the advertising and client-reporting release. Complete it after the migration and Edge Function changes have been deployed to the intended environment.

## 1. Database migrations

- [ ] Apply `20261210150000_meta_currency_and_website_lead_tracking.sql`.
- [ ] Apply `20261210170000_fix_provider_currency_sync.sql` after the first migration.
- [ ] Confirm both versions appear in Supabase migration history.
- [ ] Confirm `ad_accounts.currency` exists and the campaign guard function contains the trusted service-role exception.
- [ ] Do not delete or truncate existing `campaign_daily_metrics` rows to work around a currency error.

## 2. Meta sync and currency

- [ ] Deploy the updated `ads-sync` Edge Function.
- [ ] Run one manual sync for the Yannis client workspace.
- [ ] Confirm the four linked Meta ad accounts retain their provider-reported currencies.
- [ ] Confirm each imported campaign currency matches its parent Meta ad account.
- [ ] Confirm campaign budgets display with the same currency and unit as Meta Ads Manager.
- [ ] Confirm 90 days of daily metrics are available where Meta returns them.
- [ ] Confirm a second sync updates the same campaign records instead of creating duplicates.
- [ ] Compare spend with Meta Ads Manager using the same ad accounts, date range, and account timezone. Do not mark spend as reconciled until the figures match or the remaining difference is explained.

## 3. Website leads and attribution

- [ ] Deploy the `website-lead` Edge Function with JWT verification disabled at the gateway; the function validates the site key, origin, consent and payload itself.
- [ ] Rotate the website tracking key and reinstall both the analytics tracker and generated conversion block.
- [ ] Submit the embedded order form and complete the separate confirmation form after its thank-you message appears.
- [ ] Confirm one CRM lead is created with the expected contact details and UTM/click identifiers.
- [ ] Submit the same confirmation twice and confirm the tracking event ID prevents duplicate leads.
- [ ] Confirm Meta receives a `Lead` event only after the CRM lead save succeeds.
- [ ] Do not send a `Purchase` event unless a payment is independently confirmed and recorded as paid in the CRM.

## 4. Reporting checks

- [ ] Confirm website visitors and pageviews reflect the registered tracking site.
- [ ] Confirm paid orders and revenue remain zero until actual paid CRM orders exist.
- [ ] Confirm attributed ROAS uses CRM-paid orders and matching campaign/order currencies.
- [ ] Confirm contribution after advertising is not described as net profit.
- [ ] Check current and previous reporting periods, CSV export and print/save PDF in both agency and client views.
- [ ] Confirm mixed currencies are grouped or converted using the selected reporting currency, never silently added together.

## 5. PWA and browser installation

- [ ] Deploy the frontend over HTTPS.
- [ ] Confirm `/site.webmanifest`, `/logo-192.png`, `/logo-512.png`, `/apple-touch-icon.png`, `/OneSignalSDKWorker.js` and `/offline.html` return successfully.
- [ ] Confirm the single root-scope worker is `OneSignalSDKWorker.js`; do not register a second service worker at `/`.
- [ ] Install from Chrome/Edge using the in-app Install prompt or browser install control.
- [ ] On iPhone/iPad Safari, use Share → Add to Home Screen; web push requires iOS/iPadOS 16.4+ and the installed web app.
- [ ] Launch the installed app and verify sign-in, workspace navigation and notifications.
- [ ] Go offline and confirm the branded offline page appears. Reconnect and confirm the app reloads normally.
- [ ] Confirm Supabase API/auth responses and user-specific CRM records are never cached by the service worker.

## 6. Launch gate

- [ ] Vercel production build passes for the exact merged commit.
- [ ] Supabase migrations and required Edge Functions are deployed.
- [ ] Meta sync, lead capture, OneSignal delivery and PWA installation are tested in production.
- [ ] OneSignal scheduled dispatch and scheduled client-report cron jobs remain paused until their credentials, sender, aliases/subscriptions and delivery are verified.
- [ ] Record any provider limitation or historical backfill gap before calling the launch complete.

**Important:** the cross-origin Yannis iframe cannot expose its internal form fields or thank-you state to the parent website. The separate confirmation step records a self-confirmed enquiry; it is not proof of payment or a verified sale.
