# Aderova Pulse

Every Campaign. Every Lead. Every Result.
Private CRM and growth-intelligence platform of **Aderova Digital** (parent: Aderova Technologies). Internal agency platform with private client portals. Not a public SaaS product.

## Status

| Phase | Scope | State |
|---|---|---|
| 2.0 | Foundation: Vite + React + TypeScript + Tailwind, design tokens, responsive shells, UI primitives, Supabase client, brand assets | Code written; **not yet built or run** (no network in the authoring sandbox) |
| 2.1 | Identity database, auth, RLS, audit, owner bootstrap | **Applied to Supabase and tested** (see `supabase/tests`) |
| 2.2 | Clients, invitations, private workspaces, team and roles, agency assignments | Existing invitation flow deployed; password-backed invitation changes are in source and still need migration/function deployment and end-to-end testing |
| 2.3 | Campaigns, ad account records, manual daily metrics, CSV import, agency and client dashboards | Database applied and tested; screens written, **not yet built or run** |
| 2.4 | Leads, customers, kanban board, lead details and activities, follow-ups, lead figures on dashboards | Database applied and tested; screens written, **not yet built or run** |
| 2.5 | Products, orders, refunds, expenses, attribution and contribution reporting | Frontend wired; existing Supabase commerce schema reused; TypeScript passes; runtime build still needs verification on a complete Linux/Windows dependency install |
| 2.6 | Website analytics and report exports | Website tracking sites, privacy-conscious event collector, dashboard and CSV exports implemented; needs live-site verification |
| 2.7 | Tasks, approvals, assets, notifications and settings | Tasks, approvals, private assets, audit-log browser, notification centre and per-channel preferences implemented |
| 3 | Meta, TikTok and Google Ads API connections | OAuth foundation, campaign sync, hourly scheduler and CRM attribution report implemented; live provider credentials still required |
| 3.5 | OneSignal email and browser push notifications | SDK, service worker, delivery queue, preferences and Edge Functions deployed; live sending awaits OneSignal credentials and verified sender setup |
| 3.6 | Ad token refresh and stable campaign identity | Refresh-before-expiry for Google, TikTok and Meta long-lived tokens; campaign IDs preserved on repeat sync; provider credentials required for live validation |
| 4 | Advanced agency reporting and intelligence | Not started; AI-assisted features and client subscriptions remain excluded |

Module pages that are not built yet show an honest "scheduled for Phase X" screen. There is no mock data anywhere.

## Run locally

```bash
npm install
cp .env.example .env.local      # set VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY and VITE_ONESIGNAL_APP_ID
npm run dev                     # http://localhost:5173
npm run typecheck && npm run build
```

Only the **publishable** key belongs in the frontend. The service-role key must only ever live in Edge Function secrets.

## Supabase setup (project ref `atdpobwfhzravvkcsdxc`)

1. **Migrations**: the connected project has the current migrations applied through OneSignal notification delivery and channel preferences. For a fresh project, apply every SQL file in `supabase/migrations` in ascending filename/version order (SQL editor or Supabase CLI). The migrations create the identity, campaigns, leads, commerce, multi-currency, workflow and private-assets schemas with their RLS policies.
2. **Auth, URL configuration** (Dashboard, Authentication, URL Configuration): set *Site URL* to your deployed domain and add `http://localhost:5173` to *Redirect URLs*.
3. **First owner login**: open the app, choose **Email link**, enter `aderovapulse@gmail.com`, click the emailed link. The app asks the database to grant the `agency_owner` seat; the database allows it only for a confirmed email equal to the configured owner address and only while no owner exists.
4. **Sign-up setting**: enable "Allow new users to sign up" while creating the first agency-owner account. After that account exists, it can be disabled; new invitations create confirmed accounts server-side, and accounts without memberships cannot access workspace data (covered by the RLS tests). Add `http://localhost:5173/**` and your production domain with `/**` to the Redirect URLs so invitation and reset links return to the app.
5. **Password-backed invitations**: before using the updated invitation flow, apply `20261210220000_secure_initial_password_invitations.sql` and deploy `create-user-invitation` and `complete-initial-password-change` from `supabase/functions`. These functions require the normal Supabase Edge Function secrets; keep the service-role key server-side only. Invites collect a name, email, role, permissions, and an initial password. The password is never stored in the invitation row or sent by email; share it separately. First sign-in requires the invitee to change it. Existing email accounts are not duplicated or have their password changed.
6. **Invitation emails**: the `send-invitation-email` Edge Function sends invitations through OneSignal Email using `ONESIGNAL_APP_ID`, `ONESIGNAL_REST_API_KEY`, a verified sender address, and `APP_URL`. Until those secrets are configured, inviting still works: the app shows a link to copy and send yourself.
7. **Supabase Auth email**: sign-in-link and password-reset messages are still sent by Supabase Auth. Configure custom SMTP in Authentication → SMTP Settings for reliable authentication email delivery; this is separate from OneSignal notifications.
7. **Types**: `npm run types` regenerates `src/types/database.ts` (needs the Supabase CLI).

## Phase 2.3 notes

- **Platform-reported vs confirmed:** campaign metrics are platform-reported figures entered manually or imported. Dashboards label them as such; leads, orders, revenue, ROAS and contribution show "Not recorded yet" until Phases 2.4 and 2.5.
- **Currency:** a campaign always uses its client's reporting currency (enforced by the database), and that currency is frozen once campaigns exist. Dashboards group totals by currency and never add currencies together. Exchange-rate conversion arrives with commerce reporting.
- **CSV import:** columns `campaign, date, spend, impressions, reach, clicks, platform_leads, platform_conversions, platform_conversion_value` (template on the import page). Every row is validated server-side first; nothing is saved unless the whole file is valid. A date that already has data is replaced. Limits: 5,000 rows and 2 MB per file.
- **Visibility:** draft campaigns and agency-only timeline notes are never visible to clients. The campaign description field is visible to the client; private notes belong in the timeline.
- Reach is summed from daily values and can overcount unique people; the dashboard says so.

## Phase 2.4 notes

- **Customers and leads:** a customer is a person; a lead is one enquiry. Creating a lead reuses an existing customer with the same email, or the same phone digits (7 or more). A customer cannot be deleted while it still has leads.
- **Statuses:** New, Contacted, Qualified, Follow-up, Won, Lost. Timestamps (`qualified_at`, `won_at`, `lost_at`) are set by the database and cannot be back-dated. Won and Lost clear the follow-up date. "Qualified leads" on dashboards means any lead that ever reached Qualified or Won.
- **Who can work leads:** the Leads module is shared. Agency people (owner, assigned admins, assigned staff with the module) and the client's own team (owner, members with the module) can add and update leads. Only the agency owner and admins delete.
- **Assignment:** only people who can actually open the Leads module for that client can be assigned (checked by the database).
- **Activity history:** system entries (status, assignment, follow-up changes) are written by the database and cannot be forged. Agency-only notes are never visible to clients.
- **Privacy:** the audit log records which customer fields changed, never the personal data itself. Right-to-erasure tooling arrives with Settings (Phase 2.7).
- **Dashboards:** CRM lead figures are counted by creation date in UTC and are not filtered by ad platform. Commerce reporting is now wired to the existing commerce RPCs; figures remain empty until real orders, costs and campaign metrics are recorded.
- **Kanban:** drag a card, or use the Move control on the card (works with touch and keyboard). The board shows the 500 most recently updated leads.

## Security model

- Multi-tenant: every client organization is isolated by Row Level Security. Frontend route guards are UX only.
- Roles: `agency_owner`, `agency_admin`, `agency_staff`, `client_owner`, `client_member`. Agency admin and staff see only assigned clients; staff and client members are limited to granted modules.
- Helper functions live in the non-exposed `private` schema (`SECURITY DEFINER`, empty `search_path`).
- Invitations: `create_invitation` returns the secret token once and stores only its SHA-256 hash; clients can never read hashes. Acceptance requires the signed-in, confirmed email to match the invited address. Tokens are single-use and expire after 7 days.
- `audit_logs` is append-only for users (no write grants or policies); rows are written by database triggers.
- Run the SQL tests in `supabase/tests/` after changes to identity, campaigns, leads, commerce, workflow or website analytics policies. It rolls itself back and reports pass/fail.

## Design system

Midnight Navy `#101B35`, Cobalt `#3158D5`, Cloud Grey `#F5F7FB`, Border `#E5E9F0`, text `#182230` / `#667085`, success `#16A36A`, teal `#14A6A0`, warning `#D97706`, error `#DC2626`. Inter (body), Manrope (headings, metrics), JetBrains Mono (UTM strings, IDs); all self-hosted. Layout: bottom nav below 768px, icon rail 768-1023px, full sidebar from 1024px.

Brand assets are in `public/` (`logo-mark.svg`, `logo-horizontal.svg`, `favicon.svg`, PNG and ICO favicons, `apple-touch-icon.png`).

## Dependencies

Installed so far: React, React Router, Supabase JS, TanStack Query, Zod and React Hook Form, Tailwind helpers, Recharts (charts) and PapaParse (CSV). `exceljs`, `@react-pdf/renderer` and `date-fns` are added when reports and exports are built.

## Phase 2.5 notes

- Sales and Orders, order details, refunds, Products & Costs, expenses and contribution calculations use the existing Supabase commerce schema and functions.
- Orders count as revenue only when paid and not cancelled. Campaign attribution is explicit; unattributed orders are not counted in ROAS.
- Expenses created from the product/cost screen inherit the selected client's base currency. Refund records inherit the order's client organization.
- Contribution after advertising is not net profit; business overheads such as salaries, rent, tax and software are not included.
- The frontend routes for agency and client Sales & Orders are connected. Products & Costs is agency-side.


## Phase 2.7 notes

- **Tasks:** workspace-scoped tasks include title, description, priority, due date and status. Agency users and client users can view tasks when they have the Tasks module; only client/agency workspace managers can delete them.
- **Approvals:** the agency submits approval requests; client workspace members can approve or request changes. A request can only be reviewed once, by a client user other than the requester.
- **Notifications:** task assignments and agency approval requests create in-app notifications. Users can only read and mark their own notifications as read. Per-user preferences can disable task and approval alerts; missing preference rows remain enabled by default.
- **Team assignment:** agency owners/admins can assign active agency admins and staff to client workspaces; assigned staff are limited to those clients and granted modules.
- **Notification centre:** the global header bell shows recent alerts, unread count, per-item read state and mark-all-as-read. It links to Tasks & Approvals when that module is available.
- **Still outstanding:** account privacy/export controls, and email/push delivery preferences.


- **Reports:** agency and client workspaces can export campaign daily metrics, leads and orders to CSV for a selected date range. Exports are generated in the browser and remain subject to the database's workspace access policies.
- **Assets:** the private `client-assets` Storage bucket is limited to 25 MB per file and workspace-scoped with Storage RLS. Paths use the client organization UUID as the first folder. Downloads use short-lived signed URLs.
- **Audit log:** the owner-only page reads the latest 200 audit events. It is read-only; underlying audit records remain append-only.
- **Settings:** agency owner can edit workspace details; each agency user can edit their own profile. Client business and team settings remain in the client portal.


## Phase 2.6 notes

- **Website tracking:** create a tracking site per client hostname in Website Analytics and install the generated snippet before `</body>`. The raw site key is shown once; only its SHA-256 hash is stored in the database.
- **Collector:** the `website-analytics` Edge Function accepts up to 20 events per request, checks the request Origin against the registered hostname, validates the site key, deduplicates event IDs and rejects mismatched page hosts.
- **Privacy:** the tracker records page path/title, referrer host, UTM fields, anonymous visitor/session UUIDs and coarse device type. It does not collect names, emails, raw IP addresses, advertising IDs or full query strings. Website owners remain responsible for their consent and privacy notices.
- **Dashboard:** pageviews, sessions, anonymous visitors, daily pageviews, top pages and traffic sources are available by UTC date range (maximum 366 days). Daily pageviews and sessions can be exported to CSV. Analytics records are protected by the `analytics` module permission and workspace RLS.
- **Domain matching:** register the exact hostname used by the website (for example, `www.example.com` and `example.com` are separate hosts).
- **Key rotation:** agency owners/admins and client owners can rotate a site key. Rotating invalidates the previous key immediately; reinstall the newly generated snippet.


## Phase 2.7.1 notes

- **Notification preferences:** personal Settings (agency and client portal) lets each user choose in-app, OneSignal email and browser push delivery for task, approval and system categories. Email and push are opt-in; missing preference rows preserve the legacy in-app-on default.
- **Delivery behaviour:** task and approval database triggers create one notification record when at least one selected channel is enabled. The notification centre respects `in_app_visible`; a service-role-only outbox independently queues email and push.
- **Provider status:** OneSignal SDK, worker and invitation-email integration are deployed. Live provider delivery awaits the OneSignal App ID, REST API key, verified sender domain and production frontend App ID configuration.

- **Notification centre UI:** the global bell is available in both agency and client portal shells, including mobile. It displays recent in-app alerts and unread state; task/approval access remains governed by existing module permissions.

## Stage 3.1 — advertising platform OAuth foundation

- **Connection UI:** Connected Ad Accounts now includes provider connection controls for Meta Ads, TikTok Ads and Google Ads, scoped to an active client workspace.
- **OAuth callback:** `ads-oauth` starts the authorization flow, validates the signed-in agency member and client assignment, stores only a hash of one-time OAuth state, exchanges authorization codes server-side, discovers available ad accounts and links them to the client workspace.
- **Token security:** provider access/refresh credentials are encrypted with AES-256-GCM using `ADS_TOKEN_ENCRYPTION_KEY`. Authenticated users can read connection status fields only; token ciphertext and OAuth state are not granted to client roles or browser sessions.
- **Disconnect:** the server removes the local encrypted credential and returns linked ad account records to manual status. Meta permission revocation is attempted where supported.
- **Workspace scope:** agency owner/admin and assigned staff with Campaigns access can initiate connections. Connection metadata is visible only to agency members with the Campaigns module for that client.
- **Required Supabase Edge Function secrets:** `APP_URL`, `ADS_TOKEN_ENCRYPTION_KEY` (64 hexadecimal characters / 32 random bytes), `META_APP_ID`, `META_APP_SECRET`, `GOOGLE_ADS_CLIENT_ID`, `GOOGLE_ADS_CLIENT_SECRET`, `GOOGLE_ADS_DEVELOPER_TOKEN`, `TIKTOK_APP_ID`, and `TIKTOK_APP_SECRET`. Do not put any of these in VITE variables or commit them.
- **OAuth redirect URI:** register `https://atdpobwfhzravvkcsdxc.supabase.co/functions/v1/ads-oauth` in each provider developer app. Set `APP_URL` to the deployed CRM frontend origin. For TikTok, also register the redirect URL in the TikTok For Business app portal as required by its advertiser authorization setup.
- **Google Ads prerequisite:** the Google Ads API requires both OAuth 2.0 credentials and an approved developer token. Access level and account eligibility are controlled by Google.
- **Activation status:** both OAuth and sync Edge Functions are deployed, but provider credentials have not been configured, so no real third-party authorization or live data import has been completed.
- **Deployment:** `ads-oauth` is deployed with JWT verification disabled at the gateway because the function validates the caller's user JWT itself for POST requests; GET requests are reserved for provider callbacks and validate a one-time state value. Keep provider credentials in Supabase Edge Function Secrets. For local development, copy `supabase/functions/ads-oauth/.env.example` to a local `.env` file and never commit populated secrets.

## Stage 3.2 — advertising campaign synchronization

- Added provider campaign identity (`external_campaign_id`) and per-campaign sync timestamps.
- Added private `ad_sync_runs` history with campaign and metric row counts, status, and error detail.
- Deployed both `ads-oauth` and `ads-sync` Edge Functions. The OAuth callback authenticates provider authorization, encrypts credentials, discovers accounts and saves account links. The sync worker authenticates the signed-in user, checks agency role, client assignment and campaigns permission, decrypts provider tokens only server-side, and imports daily campaign performance for the most recent 30 days.
- Providers supported by the sync worker: Meta Ads Insights, TikTok Ads reporting, and Google Ads SearchStream. Metrics are stored with `source = 'api'`; platform-reported conversions are not treated as verified CRM orders.
- The Connected Ad Accounts screen now offers **Sync now**, refreshes campaign/reporting caches after sync, and shows recent sync runs.
- Encrypted access/refresh token columns remain unavailable to authenticated browser clients. Only the service role can write sync runs.

### Sync activation requirements

The `ads-oauth` and `ads-sync` Edge Functions are deployed to the connected Supabase project. Configure the same secure Edge Function secrets used by `ads-oauth`: `APP_URL`, `ADS_TOKEN_ENCRYPTION_KEY`, and the applicable Meta, TikTok, or Google credentials. Google sync additionally requires `GOOGLE_ADS_DEVELOPER_TOKEN`. Never place provider secrets in Vite variables or share them in chat. The app's **Sync now** action runs an on-demand 30-day backfill. Hourly scheduled processing is now active: it picks up to 5 due connections per run, retries failed connections after six hours, and uses a random Vault-held secret validated server-side. Provider credentials are still required before live provider imports can succeed.


## Stage 3.3 — automatic ads synchronization

- Enabled Supabase `pg_cron` and `pg_net` and scheduled `ads-sync` hourly. The worker selects up to 5 connections whose last attempt is at least six hours old, so larger workspaces are processed in batches across hourly runs.
- Created a random cron authorization secret directly inside Supabase Vault. The secret is never returned to the frontend or stored in the repository. The Edge Function validates it through a service-role-only database function before accepting scheduled work.
- Added `last_attempt_at` for retry throttling and `trigger_source` on sync history so manual and scheduled runs are distinguishable.
- Scheduled sync imports the same rolling 30-day daily performance window as manual sync. Provider access still depends on valid OAuth credentials and provider app approval; this deployment has not been live-tested against provider accounts because provider secrets are not configured yet.

## Stage 3.4 — CRM campaign attribution report

- Added a campaign funnel report to Reports, combining campaign spend, CRM lead records, qualified and won leads, paid non-cancelled orders, net attributed revenue, and ROAS.
- Added a separate UTM breakdown for leads that have tracking parameters but are not linked to a CRM campaign. These are kept unassigned rather than guessing a campaign from a text match.
- The report respects the selected client and date range, paginates source data to avoid silent 1,000-row truncation, and handles mixed order currencies without combining unlike values.
- ROAS is net paid attributed revenue divided by recorded campaign spend; it is not profit. Platform-reported conversions remain separate from CRM leads and paid orders.


## Stage 3.6 — advertising connection reliability

- The sync worker now refreshes provider credentials before expiry (seven-day safety window): Google uses its OAuth refresh token, TikTok uses its refresh-token endpoint, and Meta exchanges its current long-lived token for a renewed long-lived token. Updated access/refresh credentials remain encrypted server-side; the browser never receives them.
- If a provider cannot refresh a credential, the sync run reports the provider error and marks the connection for attention. The agency must reconnect the account if the provider has revoked access or the refresh token is no longer valid.
- Fixed campaign upsert behavior: the worker now looks up a campaign by `(client workspace, platform, external campaign ID)` and updates the existing row without replacing its UUID. This preserves references from leads, reports, and other CRM records. A unique-key race between manual and scheduled runs is recovered by loading and updating the row that won.
- No new database columns are required for this stage. It uses the existing encrypted `refresh_ciphertext` and `token_expires_at` fields and the existing provider campaign unique index.
- Validation: the updated Edge Function source is syntax-checked locally. Live refresh and reporting calls still require valid Meta/TikTok/Google developer credentials and connected provider accounts; no live provider credentials are stored in this repository.


## OneSignal notifications (Stage 3.5)

OneSignal handles **email notifications** and **browser push pop-ups**. Supabase remains the source of truth for CRM notification events and channel preferences; the existing notification centre remains available for in-app history. Email and push are opt-in per notification category (tasks, approvals and system).

### OneSignal dashboard setup

1. Create a OneSignal app and enable the **Web Push** platform. Set the Site URL to the exact production CRM origin (one app per origin). For local testing, create a separate OneSignal app with Site URL `http://localhost:5173`.
2. Add `public/OneSignalSDKWorker.js` at the web root; keep the OneSignal service-worker path at `/OneSignalSDKWorker.js`.
3. Enable OneSignal Email and configure a verified sender domain/address (complete the DNS authentication steps shown in the OneSignal dashboard before expecting email delivery).
4. Copy the OneSignal App ID into `.env.local` as `VITE_ONESIGNAL_APP_ID`. This ID is public; the REST API key is not.
5. In Supabase Dashboard → Edge Functions → Secrets, set `ONESIGNAL_APP_ID`, `ONESIGNAL_REST_API_KEY`, and `APP_URL` (the deployed CRM origin). Optionally set `ONESIGNAL_EMAIL_FROM_ADDRESS` and `ONESIGNAL_EMAIL_REPLY_TO_ADDRESS` to your verified sender/reply-to addresses. Never add the REST API key to a `VITE_` variable, the repo, or chat. Set `VITE_ONESIGNAL_APP_ID` in your frontend hosting environment too.
6. After those secrets are saved, enable the `aderova-pulse-onesignal-dispatch` Cron job in the Supabase SQL editor: `select cron.alter_job((select jobid from cron.job where jobname = 'aderova-pulse-onesignal-dispatch'), active := true);` The job is intentionally paused until OneSignal credentials are configured.
7. Users sign in, open Settings → Notification preferences, and opt into Email and/or Pop-up for each category. The web SDK links the signed-in Supabase user ID as OneSignal External ID and adds the verified account email only after email opt-in. Push requires browser permission and HTTPS in production. On iPhone/iPad, web push requires iOS/iPadOS 16.4+, adding the site to the Home Screen, and opening the installed web app.

The `onesignal-dispatch` Edge Function is deployed with JWT verification disabled because it validates a separate Vault-held dispatch secret. The database queue is service-role only, retries transient provider failures with backoff, and uses a stable OneSignal idempotency key per delivery. The scheduled worker is paused until the OneSignal App ID and REST API key are configured. Invitation emails, task/approval notification emails, and browser push pop-ups use OneSignal. Supabase Auth magic-link and password-reset messages remain on the separately configured Supabase SMTP provider.

## Stage 3.7 — campaign efficiency reporting

- Expanded the attribution report with campaign-level impressions, clicks, platform-reported conversions, CTR, CPC, CRM cost per lead, and CRM cost per won lead.
- Added reporting summary cards for campaign-linked CRM leads, qualified leads, won leads, paid attributed orders, advertising spend, and net attributed revenue.
- Added dedicated CSV exports for campaign attribution and unlinked UTM source groups.
- Currency totals remain grouped by currency; unlike currencies are never added together. ROAS is only calculated when the attributed order currency matches the campaign currency. Platform conversions remain distinct from CRM leads and paid orders.
- The report continues to use the selected workspace and reporting dates, and paginates all source records to avoid silent truncation.

## Stage 3.8 — period-over-period client reporting

- Campaign attribution now compares the selected reporting window with the immediately preceding window of equal length.
- Comparison dates are displayed explicitly, and the KPI tiles show changes in CRM-attributed leads, won leads, and counted paid orders.
- Previous-period ad spend is shown grouped by each campaign's configured currency; unlike currencies are never added together.
- Current-period campaign attribution, UTM diagnostics, and CSV exports remain available in both agency and client portal reporting views.
- The comparison uses the same workspace scope and source definitions as the selected-period report. It does not infer missing campaign attribution or treat platform-reported conversions as CRM outcomes.
- No database migration or new provider credential is required.


## Stage 3.9 — client-ready printable reporting

- Added a **Print / Save PDF** action to the campaign attribution report in both agency and client portal views. The browser print dialog can send the report to a printer or save it as a PDF without adding a server-side PDF dependency.
- The print layout includes Aderova Digital / Aderova Pulse branding, the selected client workspace name, current and comparison date ranges, report generation time, KPI summaries, campaign funnel metrics, UTM diagnostics, and metric definitions.
- Print styles isolate the report from application navigation and controls, use landscape paper, and compact the campaign table for a client-facing document.
- Existing workspace row-level security remains the source of access control; the printable report uses the same already-authorized data as the on-screen report.
- No database migration, email provider, or additional credential is required.


## Stage 3.10 — Scheduled client reports

- Added weekly and monthly report schedule configuration per client workspace, with timezone-aware delivery time, selectable active workspace members / assigned agency staff, enable/pause/delete controls, and delivery history.
- Added RLS-protected `report_schedules`, `report_schedule_recipients`, and `report_schedule_runs` tables. Only agency owners/admins and client owners can manage schedules; recipient rows are validated against active client memberships or agency assignments.
- Added the service-role-only `claim_due_report_schedules` RPC and `report-scheduler` Edge Function. It emails a secure sign-in link to the previous completed week/month report using OneSignal; it does not attach client data to email.
- The hourly `aderova-pulse-report-scheduler` cron job is created paused. Configure `ONESIGNAL_APP_ID`, `ONESIGNAL_REST_API_KEY`, and `APP_URL` as Edge Function secrets, then enable the cron job. Recipients must have an eligible OneSignal email subscription.
- Apply migrations `20261210120000_scheduled_client_reports.sql`, `20261210120500_scheduled_report_permissions_hardening.sql`, and `20261210121000_scheduled_report_recipient_access_refresh.sql` before deploying the Edge Function. Recipients are revalidated as active at delivery time.


## Stage 3.11 — source-currency and sync reliability

- Meta campaign spend is stored in the ad account's actual currency, not the client's reporting currency. The sync reads each account currency, imports 90 days of daily insights with pagination, and imports campaign/ad-set budgets where the provider exposes a consistent budget type.
- Existing campaign UUIDs and metric history are preserved during repeat syncs. The trusted service role can correct a provider-sourced campaign currency after metrics exist; browser-authenticated users cannot relabel historical spend.
- Apply `20261210150000_meta_currency_and_website_lead_tracking.sql` and then `20261210170000_fix_provider_currency_sync.sql` before running the updated sync. The live project migration history currently stops at `20261210141539`; the later migration files are not yet applied.
- Meta's cross-origin form limitation is handled with an explicit post-submission confirmation flow. It creates a CRM lead and fires a Meta `Lead` event only after the lead is saved. It does not create a paid order or fire `Purchase`.

## Stage 3.12 — installable PWA and final launch gate

- Added the PWA install prompt, iOS Add to Home Screen guidance, offline fallback page, and service-worker asset caching.
- PWA caching is integrated into the existing `OneSignalSDKWorker.js` root-scope worker. Do not register a separate root-scope service worker; doing so can replace OneSignal browser-push handling.
- The worker caches only same-origin static assets and the offline page. It never caches Supabase API/auth/storage/functions responses or user-specific CRM data. Live workspace operations still require an internet connection.
- See `docs/stage-3-launch-checklist.md` for the migration, sync, reporting, OneSignal, PWA and production validation gates.
- Implementation is prepared for review; do not call production launch complete until the migrations, frontend build, Edge Functions and live provider/PWA checks pass on the deployed commit.
