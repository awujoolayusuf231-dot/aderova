# Stage 3: connecting Meta, TikTok and Google Ads (real data)

Status: **not built yet.** The database already has the places real data will land (`ad_accounts`, `campaigns`,
`campaign_daily_metrics` with `source = 'api'`), and every dashboard already reads from them. What is missing is the
connection and sync layer. This page lists what you must set up with each platform. **Start the approvals now:** they
are done by the platforms, not by us, and can take days to weeks.

> Platform rules change often. The points below come from a review of each platform's developer documentation
> in December 2026. Check the linked pages again when you apply, and tell me if anything differs.

## What Aderova Pulse will do (our side)

1. A person with access to the client's ad account clicks **Connect** on the Connected Ad Accounts screen.
2. They approve access on the platform. The platform sends them back to an Edge Function (`oauth-callback-<platform>`).
3. The function stores the access/refresh token **encrypted in Supabase Vault** (never in the browser, never in a table
   readable by clients) and lists the ad accounts that person can see.
4. The agency picks which ad accounts belong to which client.
5. A scheduled job (pg_cron + Edge Function) pulls daily campaign metrics (spend, impressions, reach, clicks,
   platform-reported leads and conversions) per linked ad account, upserts them with `source = 'api'`, records a
   `sync_runs` row, and records failures in `sync_errors`. Dashboards show the last successful sync and any failure.
6. Tokens that expire or are revoked are detected, the connection is marked "needs reconnecting", and the agency is notified.

Data pulled is the same set the manual and CSV paths already use, so nothing in the dashboards changes.
Ad spend is stored in the client's reporting currency; if an ad account bills in a different currency the sync will
flag it instead of silently mixing currencies.

## What you need to do

### Meta (Facebook and Instagram Ads)
- Create a **Meta developer account** and a **Business-type app**, and enable the **Marketing API**.
- Have a verified **Meta Business Manager** for Aderova Digital. **Business verification** is required to get advanced
  access to ad data.
- Request the **`ads_read`** permission (read-only reporting is all we need; we will not request `ads_management`).
  Permissions beyond your own assets go through **App Review** (screencast of the connection flow, a privacy policy
  URL, and a description of how data is used).
- Clients must give Aderova Digital access to their ad accounts (partner sharing in Business Manager) or authorise
  through the Connect flow.
- Docs: https://developers.facebook.com/docs/marketing-api/ and https://developers.facebook.com/docs/permissions

### TikTok Ads
- Create a **TikTok for Business** account and register as a developer at the TikTok Marketing API portal, then
  **create an app**.
- Request the read scopes for ad accounts, campaigns and **reporting**, and set the **redirect URL** to our callback.
- App approval is done by TikTok (typically days). Each advertiser then authorises the app through an authorisation link;
  the resulting token is long-lived but ends if the advertiser revokes access.
- Docs: https://business-api.tiktok.com/portal/docs

### Google Ads (and Google Analytics 4)
- Create a **Google Cloud project**, enable the **Google Ads API** (and the **Google Analytics Data API** for GA4), and
  configure the **OAuth consent screen** with your privacy policy, domain and brand details. Scopes for ads and
  analytics are sensitive, so Google reviews and verifies the consent screen.
- Google is changing how Ads API access is granted: developer tokens are being phased out in favour of access levels
  tied to the Cloud project, with brand verification. Follow the current onboarding page and apply for
  **Standard** (not just Basic) access if you will connect many client accounts through one manager account.
- You need a **Google Ads manager (MCC) account** linked to each client account.
- Docs: https://developers.google.com/google-ads/api/docs/start and https://developers.google.com/analytics/devguides/reporting/data/v1

### For all three
- A public **privacy policy** and **terms** page on your own domain (the platforms require both).
- A production **domain with HTTPS** for the redirect URLs (localhost is only for testing).
- **Test accounts** with real or sandbox ad spend so we can verify the sync end to end. I cannot claim a connection
  works until it has been tested against a real account.

## What I will need from you when Stage 3 starts
App IDs and secrets (entered as Supabase Edge Function secrets, never pasted into chat or code), the approved
redirect URLs, and one ad account per platform I can test against.
