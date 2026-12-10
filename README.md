# Aderova Pulse

Every Campaign. Every Lead. Every Result.
Private CRM and growth-intelligence platform of **Aderova Digital** (parent: Aderova Technologies). Internal agency platform with private client portals. Not a public SaaS product.

## Status

| Phase | Scope | State |
|---|---|---|
| 2.0 | Foundation: Vite + React + TypeScript + Tailwind, design tokens, responsive shells, UI primitives, Supabase client, brand assets | Code written; **not yet built or run** (no network in the authoring sandbox) |
| 2.1 | Identity database, auth, RLS, audit, owner bootstrap | **Applied to Supabase and tested** (see `supabase/tests`) |
| 2.2 | Clients, invitations, private workspaces, team and roles, agency assignments | Database and Edge Function deployed and tested; screens written, **not yet built or run** |
| 2.3 | Campaigns, ad account records, manual daily metrics, CSV import, agency and client dashboards | Database applied and tested; screens written, **not yet built or run** |
| 2.4 | Leads, customers, kanban board, lead details and activities, follow-ups, lead figures on dashboards | Database applied and tested; screens written, **not yet built or run** |
| 2.5 | Products, orders, refunds, expenses, attribution and contribution reporting | Frontend wired; existing Supabase commerce schema reused; TypeScript passes; runtime build still needs verification on a complete Linux/Windows dependency install |
| 2.6 | Website analytics and report exports | Website tracking sites, privacy-conscious event collector, dashboard and CSV exports implemented; needs live-site verification |
| 2.7 | Tasks, approvals, assets, notifications and settings | Tasks, approvals, notifications, private assets, audit-log browser and agency settings are implemented; notification preferences and expanded team assignment remain |
| 3 | Meta, TikTok and Google Ads API connections | Not started; platform app approvals, OAuth credentials and test ad accounts required |
| 4 | Advanced agency reporting and intelligence | Not started; AI-assisted features and client subscriptions remain excluded |

Module pages that are not built yet show an honest "scheduled for Phase X" screen. There is no mock data anywhere.

## Run locally

```bash
npm install
cp .env.example .env.local      # set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
npm run dev                     # http://localhost:5173
npm run typecheck && npm run build
```

Only the **publishable** key belongs in the frontend. The service-role key must only ever live in Edge Function secrets.

## Supabase setup (project ref `atdpobwfhzravvkcsdxc`)

1. **Migrations**: the connected project has the current migrations applied through `notification_preferences`. For a fresh project, apply every SQL file in `supabase/migrations` in ascending filename/version order (SQL editor or Supabase CLI). The migrations create the identity, campaigns, leads, commerce, multi-currency, workflow and private-assets schemas with their RLS policies.
2. **Auth, URL configuration** (Dashboard, Authentication, URL Configuration): set *Site URL* to your deployed domain and add `http://localhost:5173` to *Redirect URLs*.
3. **First owner login**: open the app, choose **Email link**, enter `aderovapulse@gmail.com`, click the emailed link. The app asks the database to grant the `agency_owner` seat; the database allows it only for a confirmed email equal to the configured owner address and only while no owner exists.
4. **Keep "Allow new users to sign up" ON.** Invited people sign in with a one-time email link, which needs sign-ups enabled to create their account. This is safe: an account without a membership sees nothing (covered by the RLS tests).
   Also add `http://localhost:5173/**` and your production domain with `/**` to the Redirect URLs so invitation links can return to `/accept-invite`.
5. **Invitation emails (Resend)**: the `send-invitation-email` Edge Function is deployed. Set these secrets (Edge Functions, Secrets): `RESEND_API_KEY`, `RESEND_FROM` (a verified sender, e.g. `Aderova Pulse <invites@your-domain>`), `APP_URL` (e.g. `https://pulse.your-domain`). Until they are set, inviting still works: the app shows a link to copy and send yourself.
6. **Email delivery**: Supabase's built-in sender is heavily rate-limited. Configure Resend as custom SMTP (Authentication, SMTP Settings) before inviting users.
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

- **Notification preferences:** personal Settings (agency and client portal) lets each user switch task, approval and system in-app alerts on or off. The database enforces per-user read/write isolation.
- **Delivery behaviour:** task and approval database triggers check preferences before creating an in-app notification. Existing users with no preference row continue receiving alerts by default.
- **Scope:** these controls affect in-app notifications only; they do not claim to change email or browser push delivery.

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

The `ads-oauth` and `ads-sync` Edge Functions are deployed to the connected Supabase project. Configure the same secure Edge Function secrets used by `ads-oauth`: `APP_URL`, `ADS_TOKEN_ENCRYPTION_KEY`, and the applicable Meta, TikTok, or Google credentials. Google sync additionally requires `GOOGLE_ADS_DEVELOPER_TOKEN`. Never place provider secrets in Vite variables or share them in chat. The app's **Sync now** action runs an on-demand 30-day backfill; scheduled recurring sync is a separate follow-up milestone.
