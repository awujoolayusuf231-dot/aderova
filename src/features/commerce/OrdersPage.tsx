import { useState } from 'react';
import { Link } from 'react-router';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { useClients } from '@/features/clients/api';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatMoney, FULFILMENT_LABELS, PAYMENT_LABELS } from '@/lib/format';
import type { FulfilmentStatus, PaymentStatus } from '@/types/database';
import { ORDER_PAGE, useOrders, type OrderFilters } from './api';
import { AttributionPill, FulfilmentPill, PaymentPill } from './parts';

interface OrdersPageProps {
  base: string;
  clientId?: string;
  agencyMode: boolean;
}

export function OrdersPage({ base, clientId, agencyMode }: OrdersPageProps) {
  const clients = useClients();
  const [search, setSearch] = useState('');
  const [client, setClient] = useState('');
  const [payment, setPayment] = useState<'' | PaymentStatus>('');
  const [fulfilment, setFulfilment] = useState<'' | FulfilmentStatus>('');
  const [attribution, setAttribution] = useState<'' | 'attributed' | 'unattributed'>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);

  const effectiveClient = clientId ?? (client || undefined);
  const filters: OrderFilters = { clientId: effectiveClient, payment, fulfilment, attribution, from, to, search };
  const orders = useOrders(filters, page);
  const names = new Map((clients.data ?? []).map((c) => [c.id, c.name]));
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(0); };
  const count = orders.data?.count ?? 0;
  const first = count === 0 ? 0 : page * ORDER_PAGE + 1;
  const last = Math.min(count, (page + 1) * ORDER_PAGE);
  const newLink = `${base}/new${agencyMode && effectiveClient ? `?client=${effectiveClient}` : ''}`;

  return (
    <>
      <PageHeader title="Sales & Orders" description="Recorded orders. Only paid, non-cancelled orders count as revenue." actions={<LinkButton to={newLink} icon="add">New order</LinkButton>} />
      <Card className="mb-4 p-4 md:p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input label="Search" type="search" placeholder="Order number or customer" value={search} onChange={(e) => reset(setSearch)(e.target.value)} />
          {agencyMode ? (
            <Select label="Client" value={client} onChange={(e) => reset(setClient)(e.target.value)}>
              <option value="">All clients</option>
              {(clients.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          ) : null}
          <Select label="Payment" value={payment} onChange={(e) => reset(setPayment)(e.target.value as '' | PaymentStatus)}>
            <option value="">Any</option>
            {Object.entries(PAYMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select label="Fulfilment" value={fulfilment} onChange={(e) => reset(setFulfilment)(e.target.value as '' | FulfilmentStatus)}>
            <option value="">Any</option>
            {Object.entries(FULFILMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select label="Attribution" value={attribution} onChange={(e) => reset(setAttribution)(e.target.value as '' | 'attributed' | 'unattributed')}>
            <option value="">Any</option>
            <option value="attributed">Attributed to a campaign</option>
            <option value="unattributed">Unattributed</option>
          </Select>
          <Input label="From" type="date" value={from} max={to || undefined} onChange={(e) => reset(setFrom)(e.target.value)} />
          <Input label="To" type="date" value={to} min={from || undefined} onChange={(e) => reset(setTo)(e.target.value)} />
        </div>
      </Card>

      <Card>
        {orders.isPending ? <div className="space-y-3 p-4"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
        : orders.isError ? <ErrorState message={errorMessage(orders.error)} onRetry={() => void orders.refetch()} />
        : (orders.data?.rows ?? []).length === 0 ? (
          <EmptyState icon="receipt_long" title="No orders found" description="Record an order, or adjust the filters." action={<LinkButton to={newLink} icon="add">New order</LinkButton>} />
        ) : (
          <>
            <ul className="divide-y divide-line">
              {(orders.data?.rows ?? []).map((o) => (
                <li key={o.id}>
                  <Link to={`${base}/${o.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-cloud md:px-5">
                    <div className="min-w-0 flex-1 basis-48">
                      <p className="truncate text-sm font-semibold text-ink">{o.order_number} <span className="font-normal text-muted">· {o.customer_name}</span></p>
                      <p className="truncate text-xs text-muted">{[formatDate(o.order_date), agencyMode && !clientId ? names.get(o.client_org_id) : null, o.campaign_name, `${o.items_count} item${o.items_count === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <PaymentPill status={o.payment_status} />
                      <FulfilmentPill status={o.fulfilment_status} />
                      <AttributionPill status={o.attribution_status} />
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold text-navy">{formatMoney(o.total_amount, o.currency)}</p>
                      {o.refunded_amount > 0 ? <p className="text-xs text-danger">Refunded {formatMoney(o.refunded_amount, o.currency)}</p> : null}
                    </div>
                    <Icon name="chevron_right" className="text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm text-muted md:px-5">
              <span>Showing {first}–{last} of {count}</span>
              <div className="flex gap-2">
                <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>Previous</Button>
                <Button variant="secondary" disabled={last >= count} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </>
  );
}
