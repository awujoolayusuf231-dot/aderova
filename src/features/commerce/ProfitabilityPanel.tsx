import { useMemo, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { useCommerceSummary } from '@/features/dashboard/api';
import { errorMessage } from '@/lib/errors';
import { formatMoney, formatPercent, rangeFor, ratio, type RangePreset } from '@/lib/format';
import { cn } from '@/lib/utils';

const PRESETS: { id: Exclude<RangePreset, 'custom'>; label: string }[] = [
  { id: '7d', label: 'Last 7 days' }, { id: '30d', label: 'Last 30 days' }, { id: '90d', label: 'Last 90 days' }, { id: 'month', label: 'This month' },
];

/** Contribution after advertising, line by line. This is NOT net profit. */
export function ProfitabilityPanel({ clientId }: { clientId: string | null }) {
  const [preset, setPreset] = useState<Exclude<RangePreset, 'custom'>>('30d');
  const [currencyChoice, setCurrencyChoice] = useState('');
  const range = useMemo(() => rangeFor(preset), [preset]);
  const summary = useCommerceSummary({ from: range.from, to: range.to, clientId, currency: null });
  const rows = summary.data ?? [];
  const row = rows.find((r) => r.currency === currencyChoice) ?? rows[0] ?? null;
  const money = (v: number) => formatMoney(v, row?.currency ?? 'USD');
  const margin = row ? ratio(row.contribution, row.net_revenue) : null;
  const roas = row ? ratio(row.attributed_revenue, row.ad_spend) : null;

  const lines: { label: string; value: number; sign: '+' | '−' | '='; note?: string }[] = row ? [
    { label: 'Net sales revenue', value: row.net_revenue, sign: '+', note: `${row.orders_counted} paid, non-cancelled orders, after refunds (${money(row.refunds)})` },
    { label: 'Product costs', value: row.product_costs, sign: '−', note: 'Unit costs recorded on order items' },
    { label: 'Fulfilment expenses', value: row.fulfilment_expenses, sign: '−', note: 'Delivery, packaging, fulfilment and other' },
    { label: 'Payment processing fees', value: row.payment_fees, sign: '−' },
    { label: 'Advertising spend', value: row.ad_spend, sign: '−', note: 'From recorded campaign metrics' },
    { label: 'Contribution after advertising', value: row.contribution, sign: '=' },
  ] : [];

  return (
    <div className="space-y-4">
      <Card className="p-4 md:p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:w-2/3">
          <Select label="Period" value={preset} onChange={(e) => setPreset(e.target.value as Exclude<RangePreset, 'custom'>)}>
            {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </Select>
          {rows.length > 1 ? (
            <Select label="Currency" value={row?.currency ?? ''} onChange={(e) => setCurrencyChoice(e.target.value)} hint="Currencies are never added together.">
              {rows.map((r) => <option key={r.currency} value={r.currency}>{r.currency}</option>)}
            </Select>
          ) : null}
        </div>
      </Card>

      <Card>
        {summary.isPending ? <div className="space-y-3 p-4"><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
        : summary.isError ? <ErrorState message={errorMessage(summary.error)} onRetry={() => void summary.refetch()} />
        : !row ? <EmptyState icon="account_balance" title="Nothing to calculate yet" description="Record paid orders, expenses and campaign metrics for this period. Clients you cannot fully see (Sales and Campaigns) are left out." />
        : (
          <>
            <ul className="divide-y divide-line">
              {lines.map((l) => (
                <li key={l.label} className={cn('flex items-start justify-between gap-4 px-4 py-3 md:px-5', l.sign === '=' && 'bg-cobalt-subtle')}>
                  <div className="min-w-0"><p className={cn('text-sm', l.sign === '=' ? 'font-bold text-navy' : 'font-medium text-ink')}>{l.sign === '=' ? '' : `${l.sign} `}{l.label}</p>{l.note ? <p className="text-xs text-muted">{l.note}</p> : null}</div>
                  <p className={cn('shrink-0 text-sm font-semibold', l.sign === '=' && (l.value < 0 ? 'text-danger' : 'text-success'))}>{money(l.value)}</p>
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-2 gap-3 border-t border-line p-4 md:px-5">
              <div><p className="text-xs font-semibold uppercase tracking-wider text-muted">Contribution margin</p><p className="mt-1 font-display text-xl font-bold text-navy">{margin !== null ? formatPercent(margin) : '—'}</p></div>
              <div><p className="text-xs font-semibold uppercase tracking-wider text-muted">ROAS (attributed revenue)</p><p className="mt-1 font-display text-xl font-bold text-navy">{roas !== null ? `${roas.toFixed(2)}x` : '—'}</p></div>
            </div>
            <p className="border-t border-line px-4 py-3 text-xs text-muted md:px-5">
              Contribution after advertising is not net profit: salaries, rent, tax, software and other overheads are not included. Attributed revenue is net revenue of orders linked to a campaign ({money(row.attributed_revenue)}); {money(row.unattributed_revenue)} is unattributed.
            </p>
          </>
        )}
      </Card>
    </div>
  );
}
