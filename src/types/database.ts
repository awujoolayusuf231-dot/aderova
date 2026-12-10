/**
 * Hand-maintained mirror of the public schema (Phase 2.1).
 * Regenerate the full file any time with:  npm run types
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type AppRole = 'agency_owner' | 'agency_admin' | 'agency_staff' | 'client_owner' | 'client_member';
export type OrgType = 'agency' | 'client';
export type OrgStatus = 'active' | 'suspended' | 'archived';
export type MembershipStatus = 'active' | 'suspended';
export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export type OrganizationRow = {
  id: string; type: OrgType; name: string; slug: string; status: OrgStatus; base_currency: string;
  country_code: string | null; timezone: string; industry: string | null; website_url: string | null;
  logo_path: string | null; created_by: string | null; created_at: string; updated_at: string;
}
export type ProfileRow = {
  id: string; email: string; full_name: string | null; avatar_path: string | null; phone: string | null;
  job_title: string | null; locale: string; timezone: string; is_active: boolean;
  last_seen_at: string | null; created_at: string; updated_at: string;
}
export type MembershipRow = {
  id: string; organization_id: string; user_id: string; role: AppRole; status: MembershipStatus;
  module_permissions: { [key: string]: Json | undefined }; invited_by: string | null;
  created_at: string; updated_at: string;
}
export type AssignmentRow = {
  id: string; client_org_id: string; user_id: string; assigned_by: string | null; created_at: string;
}
export type InvitationRow = {
  id: string; organization_id: string; email: string; role: AppRole;
  module_permissions: { [key: string]: Json | undefined }; token_hash: string; status: InvitationStatus;
  invited_by: string | null; expires_at: string; accepted_by: string | null; accepted_at: string | null;
  created_at: string; updated_at: string;
}
export type AuditLogRow = {
  id: number; occurred_at: string; actor_id: string | null; organization_id: string | null; action: string;
  entity_type: string; entity_id: string | null; changes: Json | null; metadata: { [key: string]: Json | undefined };
}

export type AdPlatform = 'meta' | 'tiktok' | 'google' | 'other';
export type CampaignObjective = 'awareness' | 'traffic' | 'engagement' | 'leads' | 'sales' | 'app_installs' | 'other';
export type CampaignStatus = 'draft' | 'active' | 'paused' | 'completed' | 'archived';
export type BudgetType = 'daily' | 'lifetime';
export type MetricSource = 'manual' | 'csv' | 'api';
export type AdAccountStatus = 'active' | 'paused' | 'closed';
export type EventVisibility = 'internal' | 'client';
export type CampaignEventType = 'created' | 'note' | 'status_change' | 'budget_change';

export type AdAccountRow = {
  id: string; client_org_id: string; platform: AdPlatform; name: string; external_account_id: string | null; connection_id: string | null;
  status: AdAccountStatus; connection: 'manual' | 'api'; currency: string | null; notes: string | null; created_by: string | null;
  created_at: string; updated_at: string;
};
export type AdPlatformConnectionRow = { id: string; client_org_id: string; platform: 'meta' | 'tiktok' | 'google'; provider_identity: string | null; account_label: string; scopes: string[]; token_expires_at: string | null; status: 'connected' | 'expired' | 'error' | 'revoked'; last_sync_at: string | null; last_error: string | null; created_by: string | null; created_at: string; updated_at: string };
export type AdSyncRunRow = { id: string; client_org_id: string; connection_id: string; platform: 'meta' | 'tiktok' | 'google'; status: 'running' | 'success' | 'partial' | 'failed'; trigger_source: 'manual' | 'scheduled'; campaigns_seen: number; metrics_written: number; error_message: string | null; started_at: string; finished_at: string | null };
export type CampaignRow = {
  id: string; client_org_id: string; ad_account_id: string | null; name: string; platform: AdPlatform;
  objective: CampaignObjective; status: CampaignStatus; budget_amount: number | null; budget_type: BudgetType | null;
  currency: string; start_date: string | null; end_date: string | null; notes: string | null;
  created_by: string | null; created_at: string; updated_at: string; external_campaign_id: string | null; last_synced_at: string | null;
};
export type MetricRow = {
  id: string; campaign_id: string; client_org_id: string; metric_date: string; spend: number; impressions: number;
  reach: number; clicks: number; platform_leads: number; platform_conversions: number; platform_conversion_value: number;
  source: MetricSource; import_batch_id: string | null; created_by: string | null; created_at: string; updated_at: string;
};
export type CampaignEventRow = {
  id: string; campaign_id: string; client_org_id: string; event_type: CampaignEventType; body: string;
  visibility: EventVisibility; created_by: string | null; created_at: string;
};
export type ImportBatchRow = {
  id: string; client_org_id: string; kind: string; filename: string | null; row_count: number;
  inserted_count: number; updated_count: number; created_by: string | null; created_at: string;
};

export type DashboardTotalsRow = {
  currency: string; spend: number; impressions: number; reach: number; clicks: number; platform_leads: number;
  platform_conversions: number; platform_conversion_value: number; campaigns_with_data: number; clients: number;
  last_updated: string | null; unconverted?: number;
};
export type DashboardSeriesRow = {
  metric_date: string; spend: number; impressions: number; clicks: number; platform_leads: number; platform_conversion_value: number;
};
export type DashboardPlatformRow = {
  platform: AdPlatform; spend: number; impressions: number; clicks: number; platform_leads: number; platform_conversion_value: number;
};
export type DashboardClientRow = {
  client_org_id: string; client_name: string; spend: number; impressions: number; clicks: number;
  platform_leads: number; platform_conversion_value: number;
};
export type CampaignTotalsRow = {
  campaign_id: string; spend: number; impressions: number; reach: number; clicks: number; platform_leads: number;
  platform_conversions: number; platform_conversion_value: number; first_date: string | null; last_date: string | null;
  last_updated: string | null;
};
export type ImportResult =
  | { ok: true; batch_id: string; inserted: number; updated: number }
  | { ok: false; error_count: number; errors: { row: number; message: string }[] };

export type LeadStatus = 'new' | 'contacted' | 'qualified' | 'follow_up' | 'won' | 'lost';
export type LeadSource = 'website' | 'whatsapp' | 'phone' | 'social' | 'referral' | 'event' | 'other';
export type LeadActivityType = 'created' | 'note' | 'call' | 'whatsapp' | 'email' | 'meeting' | 'status_change' | 'assignment' | 'follow_up';
export type ActivityVisibility = 'internal' | 'shared';

export type CustomerRow = {
  id: string; client_org_id: string; full_name: string; email: string | null; phone: string | null;
  phone_normalized: string | null; company: string | null; country_code: string | null; city: string | null;
  notes: string | null; created_by: string | null; created_at: string; updated_at: string;
};
export type LeadRow = {
  id: string; client_org_id: string; customer_id: string; campaign_id: string | null; status: LeadStatus; source: LeadSource; website_tracking_site_id: string | null; tracking_event_id: string | null; source_label: string | null;
  utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; utm_content: string | null;
  utm_term: string | null; click_id: string | null; landing_page: string | null; assigned_to: string | null;
  follow_up_at: string | null; estimated_value: number | null; lost_reason: string | null; qualified_at: string | null;
  won_at: string | null; lost_at: string | null; created_by: string | null; created_at: string; updated_at: string;
};
export type LeadOverviewRow = Omit<LeadRow, 'website_tracking_site_id' | 'tracking_event_id'> & {
  customer_name: string; customer_email: string | null; customer_phone: string | null; customer_company: string | null;
  campaign_name: string | null; assigned_name: string | null; assigned_email: string | null;
};
export type LeadActivityRow = {
  id: string; lead_id: string; client_org_id: string; activity_type: LeadActivityType; body: string;
  visibility: ActivityVisibility; metadata: { [key: string]: Json | undefined }; created_by: string | null; created_at: string;
};
export type LeadStatsRow = { total: number; qualified: number; won: number; lost: number; open: number };
export type LeadSeriesRow = { day: string; leads: number; qualified: number };

export type ExchangeRateRow = { id: string; from_currency: string; to_currency: string; rate: number; rate_date: string; source: 'manual' | 'import' | 'api'; created_by: string | null; created_at: string };
export type TaskStatus = 'todo' | 'in_progress' | 'blocked' | 'done';
export type TaskPriority = 'low' | 'normal' | 'high' | 'urgent';
export type ApprovalStatus = 'pending' | 'approved' | 'changes_requested';
export type TaskRow = { id: string; client_org_id: string; title: string; description: string | null; status: TaskStatus; priority: TaskPriority; due_date: string | null; assigned_to: string | null; created_by: string | null; completed_at: string | null; created_at: string; updated_at: string };
export type ApprovalRequestRow = { id: string; client_org_id: string; title: string; description: string | null; status: ApprovalStatus; requested_by: string | null; reviewed_by: string | null; review_note: string | null; reviewed_at: string | null; created_at: string; updated_at: string };
export type NotificationRow = { id: string; user_id: string; client_org_id: string | null; title: string; body: string | null; category: 'task' | 'approval' | 'system'; entity_id: string | null; in_app_visible: boolean; read_at: string | null; created_at: string };
export type NotificationPreferenceRow = { user_id: string; category: 'task' | 'approval' | 'system'; in_app_enabled: boolean; email_enabled: boolean; push_enabled: boolean; updated_at: string };
export type ReportScheduleRow = { id: string; client_org_id: string; frequency: 'weekly' | 'monthly'; day_of_week: number | null; day_of_month: number | null; send_hour: number; timezone: string; enabled: boolean; next_run_at: string; last_run_at: string | null; locked_until: string | null; created_by: string; created_at: string; updated_at: string };
export type ReportScheduleRecipientRow = { schedule_id: string; user_id: string; created_at: string };
export type ReportScheduleRunRow = { id: string; schedule_id: string; period_from: string; period_to: string; status: 'sending' | 'sent' | 'partial' | 'failed'; recipients_count: number; sent_count: number; error_message: string | null; started_at: string; finished_at: string | null };
export type NotificationDeliveryRow = { id: string; notification_id: string; user_id: string; channel: 'email' | 'push'; status: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped'; attempts: number; next_attempt_at: string; onesignal_message_id: string | null; last_error: string | null; sent_at: string | null; created_at: string; updated_at: string };
export type WebsiteTrackingSiteRow = { id: string; client_org_id: string; label: string; domain: string; write_key_hash: string; is_active: boolean; created_by: string | null; created_at: string; updated_at: string };
export type WebsiteEventRow = { id: number; site_id: string; event_id: string; visitor_id: string; session_id: string; event_name: 'page_view' | 'custom'; page_url: string; page_path: string; page_title: string | null; referrer: string | null; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; utm_term: string | null; utm_content: string | null; device_type: 'mobile' | 'tablet' | 'desktop' | 'unknown'; occurred_at: string; received_at: string };

export type PaymentStatus = 'pending' | 'paid' | 'failed';
export type FulfilmentStatus = 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
export type ExpenseCategory = 'delivery' | 'packaging' | 'fulfilment' | 'payment_processing' | 'other';
export type ProductRow = {
  id: string; client_org_id: string; name: string; category: string | null; sku: string | null;
  selling_price: number; cost_price: number; track_inventory: boolean; stock_quantity: number | null;
  reorder_level: number | null; is_active: boolean; created_by: string | null; created_at: string; updated_at: string;
};
export type OrderRow = {
  id: string; client_org_id: string; order_number: string; customer_id: string | null; lead_id: string | null;
  campaign_id: string | null; customer_name: string; order_date: string; payment_status: PaymentStatus;
  fulfilment_status: FulfilmentStatus; currency: string; items_total: number; discount_amount: number;
  shipping_amount: number; total_amount: number | null; refunded_amount: number; notes: string | null;
  created_by: string | null; created_at: string; updated_at: string;
};
export type OrderItemRow = {
  id: string; order_id: string; client_org_id: string; product_id: string | null; product_name: string;
  quantity: number; unit_price: number; unit_cost: number; line_total: number | null; created_at: string;
};
export type RefundRow = {
  id: string; order_id: string; client_org_id: string; amount: number; reason: string | null;
  refunded_at: string; created_by: string | null; created_at: string;
};
export type ExpenseRow = {
  id: string; client_org_id: string; category: ExpenseCategory; amount: number; currency: string;
  expense_date: string; description: string | null; order_id: string | null; created_by: string | null;
  created_at: string; updated_at: string;
};
export type OrderOverviewRow = {
  id: string; client_org_id: string; order_number: string; customer_id: string | null; lead_id: string | null;
  campaign_id: string | null; customer_name: string; order_date: string; payment_status: PaymentStatus;
  fulfilment_status: FulfilmentStatus; currency: string; items_total: number; discount_amount: number;
  shipping_amount: number; total_amount: number; refunded_amount: number; notes: string | null;
  created_by: string | null; created_at: string; updated_at: string; campaign_name: string | null;
  refund_status: string | null; attribution_status: 'attributed' | 'unattributed'; counted: boolean; items_count: number;
};
export type CommerceSummaryRow = {
  ad_spend: number; attributed_revenue: number; clients: number; contribution: number; currency: string;
  fulfilment_expenses: number; gross_revenue: number; net_revenue: number; orders_counted: number;
  payment_fees: number; product_costs: number; refunds: number; unattributed_revenue: number; unconverted: number;
};
export type CommerceSeriesRow = { attributed_revenue: number; day: string; net_revenue: number; spend: number };


type TableDef<R, Required extends keyof R> = {
  Row: R;
  Insert: Pick<R, Required> & Partial<Omit<R, Required>>;
  Update: Partial<R>;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      organizations: TableDef<OrganizationRow, 'type' | 'name' | 'slug'>;
      exchange_rates: TableDef<ExchangeRateRow, 'from_currency' | 'to_currency' | 'rate' | 'rate_date'>;
      tasks: TableDef<TaskRow, 'client_org_id' | 'title'>;
      approval_requests: TableDef<ApprovalRequestRow, 'client_org_id' | 'title'>;
      notifications: TableDef<NotificationRow, 'user_id' | 'title' | 'category'>;
      notification_preferences: TableDef<NotificationPreferenceRow, 'user_id' | 'category'>;
      notification_deliveries: TableDef<NotificationDeliveryRow, 'notification_id' | 'user_id' | 'channel'>;
      report_schedules: TableDef<ReportScheduleRow, 'client_org_id' | 'frequency' | 'next_run_at' | 'created_by'>;
      report_schedule_recipients: TableDef<ReportScheduleRecipientRow, 'schedule_id' | 'user_id'>;
      report_schedule_runs: TableDef<ReportScheduleRunRow, 'schedule_id' | 'period_from' | 'period_to'>;
      website_tracking_sites: TableDef<WebsiteTrackingSiteRow, 'client_org_id' | 'label' | 'domain' | 'write_key_hash'>;
      website_events: TableDef<WebsiteEventRow, 'site_id' | 'event_id' | 'visitor_id' | 'session_id' | 'page_url' | 'page_path' | 'occurred_at'>;
      profiles: TableDef<ProfileRow, 'id' | 'email'>;
      organization_memberships: TableDef<MembershipRow, 'organization_id' | 'user_id' | 'role'>;
      agency_client_assignments: TableDef<AssignmentRow, 'client_org_id' | 'user_id'>;
      invitations: TableDef<InvitationRow, 'organization_id' | 'email' | 'role' | 'token_hash'>;
      audit_logs: TableDef<AuditLogRow, 'action' | 'entity_type'>;
      ad_accounts: TableDef<AdAccountRow, 'client_org_id' | 'platform' | 'name'>;
      ad_platform_connections: TableDef<AdPlatformConnectionRow, 'client_org_id' | 'platform'>;
      ad_sync_runs: TableDef<AdSyncRunRow, 'client_org_id' | 'connection_id' | 'platform'>;
      campaigns: TableDef<CampaignRow, 'client_org_id' | 'name' | 'platform'>;
      campaign_daily_metrics: TableDef<MetricRow, 'campaign_id' | 'metric_date'>;
      campaign_events: TableDef<CampaignEventRow, 'campaign_id' | 'body'>;
      import_batches: TableDef<ImportBatchRow, 'client_org_id' | 'row_count' | 'inserted_count' | 'updated_count'>;
      customers: TableDef<CustomerRow, 'client_org_id' | 'full_name'>;
      leads: TableDef<LeadRow, 'client_org_id' | 'customer_id'>;
      lead_activities: TableDef<LeadActivityRow, 'lead_id' | 'body'>;
      products: TableDef<ProductRow, 'client_org_id' | 'name'>;
      orders: TableDef<OrderRow, 'client_org_id' | 'order_number' | 'customer_name' | 'currency'>;
      order_items: TableDef<OrderItemRow, 'order_id' | 'client_org_id' | 'product_name' | 'quantity' | 'unit_price'>;
      refunds: TableDef<RefundRow, 'order_id' | 'amount'>;
      expenses: TableDef<ExpenseRow, 'client_org_id' | 'category' | 'amount'>;
    };
    Views: { lead_overview: { Row: LeadOverviewRow; Relationships: [] }; order_overview: { Row: OrderOverviewRow; Relationships: [] } };
    Functions: {
      claim_due_report_schedules: { Args: { p_limit?: number }; Returns: { schedule_id: string; client_org_id: string; frequency: string; day_of_week: number | null; day_of_month: number | null; send_hour: number; timezone: string; recipient_ids: string[] }[] };
      is_report_schedule_worker_secret: { Args: { p_secret: string }; Returns: boolean };
      claim_onesignal_notification_deliveries: { Args: { p_limit?: number }; Returns: { delivery_id: string; user_id: string; channel: 'email' | 'push'; title: string; body: string | null; category: string; entity_id: string | null; email: string; channel_enabled: boolean; attempts: number }[] };
      is_onesignal_dispatch_secret: { Args: { p_secret: string }; Returns: boolean };
      bootstrap_agency_owner: { Args: Record<PropertyKey, never>; Returns: string };
      create_invitation: {
        Args: { p_org: string; p_email: string; p_role: AppRole; p_module_permissions?: Json };
        Returns: { out_invitation_id: string; out_token: string; out_expires_at: string }[];
      };
      accept_invitation: { Args: { p_token: string }; Returns: Json };
      invitation_preview: { Args: { p_token: string }; Returns: Json };
      import_campaign_metrics: { Args: { p_client: string; p_filename: string; p_rows: Json }; Returns: Json };
      dashboard_totals: { Args: { p_from: string; p_to: string; p_client?: string | null; p_platform?: AdPlatform | null }; Returns: DashboardTotalsRow[] };
      dashboard_series: { Args: { p_from: string; p_to: string; p_client?: string | null; p_platform?: AdPlatform | null; p_currency?: string | null }; Returns: DashboardSeriesRow[] };
      dashboard_by_platform: { Args: { p_from: string; p_to: string; p_client?: string | null; p_currency?: string | null }; Returns: DashboardPlatformRow[] };
      dashboard_by_client: { Args: { p_from: string; p_to: string; p_platform?: AdPlatform | null; p_currency?: string | null }; Returns: DashboardClientRow[] };
      campaign_totals: { Args: { p_client?: string | null }; Returns: CampaignTotalsRow[] };
      create_lead: {
        Args: {
          p_client: string; p_full_name: string; p_email?: string | null; p_phone?: string | null; p_company?: string | null;
          p_country_code?: string | null; p_source?: LeadSource; p_campaign_id?: string | null; p_assigned_to?: string | null;
          p_follow_up_at?: string | null; p_estimated_value?: number | null; p_note?: string | null; p_tracking?: Json;
        };
        Returns: string;
      };
      lead_stats: { Args: { p_from: string; p_to: string; p_client?: string | null }; Returns: LeadStatsRow[] };
      lead_series: { Args: { p_from: string; p_to: string; p_client?: string | null }; Returns: LeadSeriesRow[] };
      campaign_status_counts: { Args: { p_client?: string | null }; Returns: { status: CampaignStatus; total: number }[] };
      create_order: { Args: { p_client: string; p_customer_name: string; p_items: Json; p_order_number?: string | null; p_customer_id?: string | null; p_lead_id?: string | null; p_campaign_id?: string | null; p_order_date?: string; p_payment_status?: PaymentStatus; p_fulfilment_status?: FulfilmentStatus; p_discount?: number; p_shipping?: number; p_notes?: string | null; p_currency?: string }; Returns: string };
      set_order_items: { Args: { p_order: string; p_items: Json }; Returns: undefined };
      commerce_summary: { Args: { p_from: string; p_to: string; p_client?: string | null; p_currency?: string | null; p_report_currency?: string | null }; Returns: CommerceSummaryRow[] };
      commerce_series: { Args: { p_from: string; p_to: string; p_client?: string | null; p_currency?: string | null; p_report_currency?: string | null }; Returns: CommerceSeriesRow[] };
      missing_rates: { Args: { p_from: string; p_to: string; p_client?: string | null; p_report_currency: string }; Returns: { currency: string; first_date: string; last_date: string; records: number }[] };
      create_website_tracking_site: { Args: { p_client_org: string; p_label: string; p_domain: string }; Returns: { site_id: string; write_key: string; domain: string }[] };
      rotate_website_tracking_key: { Args: { p_site_id: string }; Returns: { site_id: string; write_key: string; domain: string }[] };
      website_analytics_summary: { Args: { p_client_org: string; p_from: string; p_to: string }; Returns: Json };
    };
    Enums: {
      app_role: AppRole; org_type: OrgType; org_status: OrgStatus;
      membership_status: MembershipStatus; invitation_status: InvitationStatus;
      ad_platform: AdPlatform; campaign_status: CampaignStatus; payment_status: PaymentStatus;
      fulfilment_status: FulfilmentStatus; expense_category: ExpenseCategory;
    };
    CompositeTypes: { [_ in never]: never };
  };
};
