export function formatMoney(amount: number, currency: string, compact = false): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      notation: compact ? 'compact' : 'standard',
      maximumFractionDigits: compact ? 1 : 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString()}`;
  }
}

export function formatNumber(n: number, compact = false): string {
  return new Intl.NumberFormat(undefined, { notation: compact ? 'compact' : 'standard', maximumFractionDigits: compact ? 1 : 0 }).format(n);
}

export function formatPercent(ratio: number): string {
  return `${(ratio * 100).toFixed(2)}%`;
}

/** Divides safely; returns null instead of Infinity or NaN. */
export function ratio(numerator: number, denominator: number): number | null {
  return denominator > 0 ? numerator / denominator : null;
}

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export type RangePreset = '7d' | '30d' | '90d' | 'month' | 'custom';

export function rangeFor(preset: Exclude<RangePreset, 'custom'>, now = new Date()): { from: string; to: string } {
  const to = toISODate(now);
  if (preset === 'month') return { from: toISODate(new Date(now.getFullYear(), now.getMonth(), 1)), to };
  const days = preset === '7d' ? 6 : preset === '30d' ? 29 : 89;
  const start = new Date(now);
  start.setDate(start.getDate() - days);
  return { from: toISODate(start), to };
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export const PLATFORM_LABELS: Record<string, string> = { meta: 'Meta', tiktok: 'TikTok', google: 'Google', other: 'Other' };
export const OBJECTIVE_LABELS: Record<string, string> = {
  awareness: 'Awareness', traffic: 'Traffic', engagement: 'Engagement', leads: 'Leads', sales: 'Sales', app_installs: 'App installs', other: 'Other',
};
export const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft', active: 'Active', paused: 'Paused', completed: 'Completed', archived: 'Archived',
};

export const LEAD_STATUS_LABELS: Record<string, string> = {
  new: 'New', contacted: 'Contacted', qualified: 'Qualified', follow_up: 'Follow-up', won: 'Won', lost: 'Lost',
};
export const LEAD_STATUSES = ['new', 'contacted', 'qualified', 'follow_up', 'won', 'lost'] as const;
export const LEAD_SOURCE_LABELS: Record<string, string> = {
  website: 'Website', whatsapp: 'WhatsApp', phone: 'Phone', social: 'Social media', referral: 'Referral', event: 'Event', other: 'Other',
};
export const ACTIVITY_LABELS: Record<string, string> = {
  created: 'Created', note: 'Note', call: 'Call', whatsapp: 'WhatsApp', email: 'Email', meeting: 'Meeting',
  status_change: 'Status', assignment: 'Assignment', follow_up: 'Follow-up',
};

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** <input type="datetime-local"> value (local time) from an ISO timestamp. */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const PAYMENT_LABELS: Record<string, string> = { pending: 'Pending', paid: 'Paid', failed: 'Failed' };
export const FULFILMENT_LABELS: Record<string, string> = { pending: 'Pending', processing: 'Processing', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };
export const EXPENSE_LABELS: Record<string, string> = { delivery: 'Delivery', packaging: 'Packaging', fulfilment: 'Fulfilment', payment_processing: 'Payment processing', other: 'Other' };
