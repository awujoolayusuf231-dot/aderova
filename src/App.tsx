import { Navigate, Route, Routes, useLocation } from 'react-router';
import { AgencyShell } from '@/app/AgencyShell';
import { PortalShell } from '@/app/PortalShell';
import { RequireArea, RootRedirect } from '@/app/guards';
import { AdAccountsPage } from '@/features/campaigns/AdAccountsPage';
import { CampaignFormPage } from '@/features/campaigns/CampaignFormPage';
import { CampaignImportPage } from '@/features/campaigns/CampaignImportPage';
import { AgencyCampaignDetail, AgencyCampaigns, PortalCampaignDetail, PortalCampaigns } from '@/features/campaigns/routes';
import { AgencyLeadDetail, AgencyLeadNew, AgencyLeads, PortalLeadDetail, PortalLeadNew, PortalLeads } from '@/features/leads/routes';
import { ClientCreatePage } from '@/features/clients/ClientCreatePage';
import { ClientDetailPage } from '@/features/clients/ClientDetailPage';
import { ClientsPage } from '@/features/clients/ClientsPage';
import { AgencyOverview } from '@/features/overview/AgencyOverview';
import { AgencyOrders, AgencyOrderNew, AgencyOrderDetail, PortalOrders, PortalOrderNew, PortalOrderDetail } from '@/features/commerce/routes';
import { ProductsPage } from '@/features/commerce/ProductsPage';
import { PortalSettings } from '@/features/portal/PortalSettings';
import { AgencyTeamPage } from '@/features/team/AgencyTeamPage';
import { WorkPage } from '@/features/work/WorkPage';
import { ReportsPage } from '@/features/reports/ReportsPage';
import { AuditLogPage } from '@/features/audit/AuditLogPage';
import { AssetsPage } from '@/features/work/AssetsPage';
import { AgencySettingsPage } from '@/features/work/AgencySettingsPage';
import { AnalyticsPage } from '@/features/analytics/AnalyticsPage';
import { PortalOverview } from '@/features/overview/PortalOverview';
import { AcceptInvite } from '@/pages/AcceptInvite';
import { ChangeInitialPassword } from '@/pages/ChangeInitialPassword';
import { ModulePlaceholder } from '@/pages/ModulePlaceholder';
import { NoAccess } from '@/pages/NoAccess';
import { NotFound } from '@/pages/NotFound';
import { ResetPassword } from '@/pages/ResetPassword';
import { SignIn } from '@/pages/SignIn';
import { MediaBuyerPortfolio } from '@/pages/MediaBuyerPortfolio';
import { AgencyHome } from '@/pages/AgencyHome';
import { useAuth } from '@/features/auth/useAuth';
import { PrivacyPolicyPage, TermsOfServicePage } from '@/pages/LegalPages';

interface ModuleConfig {
  path: string;
  title: string;
  icon: string;
  phase: string;
  description: string;
}

const agencyModules: ModuleConfig[] = [
  { path: 'analytics', title: 'Website Analytics', icon: 'insights', phase: 'Phase 2.6', description: 'Traffic, UTM and source reporting, plus the tracking installation guide.' },
  { path: 'reports', title: 'Reports', icon: 'description', phase: 'Phase 2.6', description: 'Executive, campaign, lead and sales reports with PDF, CSV and Excel export.' },
  { path: 'tasks', title: 'Tasks & Approvals', icon: 'task_alt', phase: 'Phase 2.7', description: 'Tasks, deadlines and client approvals.' },
  { path: 'assets', title: 'Assets & Files', icon: 'folder_open', phase: 'Phase 2.7', description: 'Private file uploads with access-controlled downloads.' },
  { path: 'audit-log', title: 'Audit Log', icon: 'history', phase: 'Phase 2.7', description: 'A searchable record of important administrative actions. Events are already being recorded.' },
  { path: 'settings', title: 'Settings', icon: 'settings', phase: 'Phase 2.7', description: 'Agency settings, privacy and notification preferences.' },
];

const portalModules: ModuleConfig[] = [
  { path: 'analytics', title: 'Website Analytics', icon: 'insights', phase: 'Phase 2.6', description: 'Your website traffic and sources.' },
  { path: 'reports', title: 'Reports', icon: 'description', phase: 'Phase 2.6', description: 'Reports prepared for you by your agency.' },
  { path: 'tasks', title: 'Tasks & Approvals', icon: 'task_alt', phase: 'Phase 2.7', description: 'Items waiting for your review and approval.' },
  { path: 'assets', title: 'Assets & Files', icon: 'folder_open', phase: 'Phase 2.7', description: 'Files shared between you and your agency.' },
];

export function App() {
  const auth = useAuth();
  const location = useLocation();

  if (
    auth.user?.app_metadata?.must_change_password === true &&
    location.pathname !== '/change-initial-password' &&
    location.pathname !== '/reset-password'
  ) {
    return <Navigate to="/change-initial-password" replace state={{ from: location }} />;
  }

  return (
    <Routes>
      <Route path="/" element={<AgencyHome />} />
      <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
      <Route path="/terms-of-service" element={<TermsOfServicePage />} />
      <Route path="/app" element={<RootRedirect />} />
      <Route path="/sign-in" element={<SignIn />} />
      <Route path="/media-buyer" element={<MediaBuyerPortfolio />} />
      <Route path="/no-access" element={<NoAccess />} />
      <Route path="/accept-invite" element={<AcceptInvite />} />
      <Route path="/change-initial-password" element={<ChangeInitialPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      <Route element={<RequireArea area="agency" />}>
        <Route path="/agency" element={<AgencyShell />}>
          <Route index element={<AgencyOverview />} />
          <Route path="clients" element={<ClientsPage />} />
          <Route path="clients/new" element={<ClientCreatePage />} />
          <Route path="clients/:clientId" element={<ClientDetailPage />} />
          <Route path="team" element={<AgencyTeamPage />} />
          <Route path="campaigns" element={<AgencyCampaigns />} />
          <Route path="campaigns/new" element={<CampaignFormPage />} />
          <Route path="campaigns/import" element={<CampaignImportPage />} />
          <Route path="campaigns/:campaignId" element={<AgencyCampaignDetail />} />
          <Route path="campaigns/:campaignId/edit" element={<CampaignFormPage />} />
          <Route path="ad-accounts" element={<AdAccountsPage />} />
          <Route path="sales" element={<AgencyOrders />} />
          <Route path="sales/new" element={<AgencyOrderNew />} />
          <Route path="sales/:orderId" element={<AgencyOrderDetail />} />
          <Route path="products" element={<ProductsPage />} />
          <Route path="leads" element={<AgencyLeads />} />
          <Route path="leads/new" element={<AgencyLeadNew />} />
          <Route path="leads/:leadId" element={<AgencyLeadDetail />} />
          <Route path="analytics" element={<AnalyticsPage mode="agency" />} />
          <Route path="tasks" element={<WorkPage mode="agency" />} />
          <Route path="reports" element={<ReportsPage mode="agency" />} />
          <Route path="assets" element={<AssetsPage mode="agency" />} />
          <Route path="settings" element={<AgencySettingsPage />} />
          <Route path="audit-log" element={<AuditLogPage />} />
          {agencyModules.filter((m) => !['analytics', 'tasks', 'reports', 'assets', 'audit-log', 'settings'].includes(m.path)).map((m) => (
            <Route key={m.path} path={m.path} element={<ModulePlaceholder {...m} />} />
          ))}
          <Route path="*" element={<Navigate to="/agency" replace />} />
        </Route>
      </Route>

      <Route element={<RequireArea area="client" />}>
        <Route path="/portal/:orgSlug" element={<PortalShell />}>
          <Route index element={<PortalOverview />} />
          <Route path="settings" element={<PortalSettings />} />
          <Route path="sales" element={<PortalOrders />} />
          <Route path="sales/new" element={<PortalOrderNew />} />
          <Route path="sales/:orderId" element={<PortalOrderDetail />} />
          <Route path="campaigns" element={<PortalCampaigns />} />
          <Route path="campaigns/:campaignId" element={<PortalCampaignDetail />} />
          <Route path="leads" element={<PortalLeads />} />
          <Route path="leads/new" element={<PortalLeadNew />} />
          <Route path="leads/:leadId" element={<PortalLeadDetail />} />
          <Route path="analytics" element={<AnalyticsPage mode="portal" />} />
          <Route path="tasks" element={<WorkPage mode="portal" />} />
          <Route path="reports" element={<ReportsPage mode="portal" />} />
          <Route path="assets" element={<AssetsPage mode="portal" />} />
          {portalModules.filter((m) => !['analytics', 'tasks', 'reports', 'assets'].includes(m.path)).map((m) => (
            <Route key={m.path} path={m.path} element={<ModulePlaceholder {...m} />} />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
