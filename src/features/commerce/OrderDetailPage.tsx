import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { useCampaigns } from '@/features/campaigns/api';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatMoney, FULFILMENT_LABELS, PAYMENT_LABELS } from '@/lib/format';
import type { FulfilmentStatus, OrderItemRow, PaymentStatus } from '@/types/database';
import {
  addRefund, deleteOrder, deleteRefund, refreshCommerceData, setOrderItems, updateOrder, useOrder, useOrderItems, useProducts, useRefunds,
  type OrderPatch,
} from './api';
import { draftsToInputs, ItemsEditor, newDraftItem, type DraftItem } from './ItemsEditor';
import { AttributionPill, FulfilmentPill, PaymentPill } from './parts';

const toDrafts = (items: OrderItemRow[]): DraftItem[] =>
  items.map((i) => ({ key: i.id, productId: i.product_id ?? '', name: i.product_name, quantity: String(i.quantity), price: String(i.unit_price), cost: String(i.unit_cost) }));

interface OrderDetailPageProps {
  base: string;
  campaignsBase: string;
  leadsBase: string;
  agencyMode: boolean;
}

export function OrderDetailPage({ base, campaignsBase, leadsBase, agencyMode }: OrderDetailPageProps) {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { agency } = useAuth();
  const order = useOrder(orderId);
  const items = useOrderItems(orderId);
  const refunds = useRefunds(orderId);
  const campaigns = useCampaigns(order.data?.client_org_id);
  const products = useProducts(order.data?.client_org_id);

  const [editItems, setEditItems] = useState<DraftItem[] | null>(null);
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const role = agency?.membership.role;
  const canDelete = agencyMode && (role === 'agency_owner' || role === 'agency_admin');
  const done = async () => { await refreshCommerceData(queryClient); };

  const patch = useMutation({ mutationFn: (p: OrderPatch) => updateOrder(orderId as string, p), onSuccess: done, onError: (e) => setError(errorMessage(e)) });
  const saveItems = useMutation({
    mutationFn: (drafts: DraftItem[]) => setOrderItems(orderId as string, draftsToInputs(drafts)),
    onSuccess: async () => { setEditItems(null); await done(); },
    onError: (e) => setError(errorMessage(e)),
  });
  const refund = useMutation({
    mutationFn: async () => {
      const amount = Number(refundAmount.replace(/,/g, ''));
      if (!(amount > 0)) throw new Error('Enter a refund amount greater than 0.');
      await addRefund(orderId as string, amount, refundReason.trim());
    },
    onSuccess: async () => { setRefundOpen(false); setRefundAmount(''); setRefundReason(''); await done(); },
    onError: (e) => setError(errorMessage(e)),
  });
  const unrefund = useMutation({ mutationFn: (id: string) => deleteRefund(id), onSuccess: done, onError: (e) => setError(errorMessage(e)) });
  const remove = useMutation({
    mutationFn: () => deleteOrder(orderId as string),
    onSuccess: async () => { await done(); navigate(base); },
    onError: (e) => { setDeleting(false); setError(errorMessage(e)); },
  });

  if (order.isPending) return <Skeleton className="h-48" />;
  if (order.isError) return <Card><ErrorState message={errorMessage(order.error)} onRetry={() => void order.refetch()} /></Card>;
  if (!order.data) return <Card><EmptyState icon="search_off" title="Order not found" description="It may have been deleted, or you may not have access." action={<LinkButton to={base} variant="secondary">Back to orders</LinkButton>} /></Card>;
  const o = order.data;
  const money = (v: number) => formatMoney(v, o.currency);
  const remaining = o.total_amount - o.refunded_amount;
  const itemRows = items.data ?? [];
  const cost = itemRows.reduce((s, i) => s + i.quantity * i.unit_cost, 0);

  return (
    <>
      <Link to={base} className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-cobalt hover:underline"><Icon name="arrow_back" className="text-[18px]" /> Sales & Orders</Link>
      <PageHeader
        title={`Order ${o.order_number}`}
        description={`${o.customer_name} · ${formatDate(o.order_date)}`}
        actions={<><PaymentPill status={o.payment_status} /><FulfilmentPill status={o.fulfilment_status} /><AttributionPill status={o.attribution_status} />
          {canDelete ? <Button variant="ghost" icon="delete" className="hover:!text-danger" onClick={() => setDeleting(true)}>Delete</Button> : null}</>}
      />
      {error ? <p role="alert" className="mb-3 text-sm text-danger">{error}</p> : null}

      <div className="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-5">
        <div className="space-y-4 md:space-y-6 lg:col-span-3">
          <Card>
            <div className="flex items-center justify-between border-b border-line px-4 py-3 md:px-5">
              <h2 className="text-base font-semibold text-navy">Items</h2>
              <Button variant="secondary" icon="edit" onClick={() => setEditItems(toDrafts(itemRows).length ? toDrafts(itemRows) : [newDraftItem()])}>Edit items</Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead><tr className="border-b border-line text-left text-xs font-semibold uppercase tracking-wider text-muted">
                  <th className="px-4 py-2.5">Item</th><th className="px-4 py-2.5 text-right">Qty</th><th className="px-4 py-2.5 text-right">Unit price</th><th className="px-4 py-2.5 text-right">Unit cost</th><th className="px-4 py-2.5 text-right">Total</th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {itemRows.map((i) => (
                    <tr key={i.id}><td className="px-4 py-2.5 font-medium text-ink">{i.product_name}</td><td className="px-4 py-2.5 text-right">{i.quantity}</td>
                      <td className="px-4 py-2.5 text-right">{money(i.unit_price)}</td><td className="px-4 py-2.5 text-right text-muted">{money(i.unit_cost)}</td><td className="px-4 py-2.5 text-right">{money(i.line_total ?? 0)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="space-y-1.5 border-t border-line p-4 text-sm md:px-5">
              <div className="flex justify-between"><dt className="text-muted">Items</dt><dd>{money(o.items_total)}</dd></div>
              {o.discount_amount > 0 ? <div className="flex justify-between"><dt className="text-muted">Discount</dt><dd>−{money(o.discount_amount)}</dd></div> : null}
              {o.shipping_amount > 0 ? <div className="flex justify-between"><dt className="text-muted">Shipping</dt><dd>{money(o.shipping_amount)}</dd></div> : null}
              <div className="flex justify-between border-t border-line pt-2 font-semibold text-navy"><dt>Total</dt><dd>{money(o.total_amount)}</dd></div>
              {o.refunded_amount > 0 ? <div className="flex justify-between text-danger"><dt>Refunded</dt><dd>−{money(o.refunded_amount)}</dd></div> : null}
              {o.refunded_amount > 0 ? <div className="flex justify-between font-semibold"><dt>Net</dt><dd>{money(remaining)}</dd></div> : null}
              <div className="flex justify-between text-xs text-muted"><dt>Product cost</dt><dd>{money(cost)}</dd></div>
            </dl>
          </Card>

          <Card>
            <div className="flex items-center justify-between border-b border-line px-4 py-3 md:px-5">
              <h2 className="text-base font-semibold text-navy">Refunds</h2>
              <Button variant="secondary" icon="undo" disabled={o.payment_status !== 'paid' || remaining <= 0} onClick={() => { setError(null); setRefundOpen(true); }}>Record refund</Button>
            </div>
            {(refunds.data ?? []).length === 0 ? <p className="p-4 text-sm text-muted md:px-5">{o.payment_status === 'paid' ? 'No refunds recorded.' : 'Only paid orders can be refunded.'}</p> : (
              <ul className="divide-y divide-line">
                {(refunds.data ?? []).map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-4 py-3 md:px-5">
                    <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-ink">{money(r.amount)}</p><p className="truncate text-xs text-muted">{formatDate(r.refunded_at)}{r.reason ? ` · ${r.reason}` : ''}</p></div>
                    {canDelete ? <Button variant="ghost" className="!px-2.5 hover:!text-danger" aria-label="Delete refund" loading={unrefund.isPending && unrefund.variables === r.id} onClick={() => { setError(null); unrefund.mutate(r.id); }}><Icon name="delete" /></Button> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-4 md:space-y-6 lg:col-span-2">
          <Card className="space-y-4 p-4 md:p-5">
            <Select label="Payment status" value={o.payment_status} disabled={patch.isPending} onChange={(e) => { setError(null); patch.mutate({ payment_status: e.target.value as PaymentStatus }); }}>
              {Object.entries(PAYMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
            <Select label="Fulfilment status" value={o.fulfilment_status} disabled={patch.isPending} onChange={(e) => { setError(null); patch.mutate({ fulfilment_status: e.target.value as FulfilmentStatus }); }}>
              {Object.entries(FULFILMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
            <Select label="Campaign (attribution)" value={o.campaign_id ?? ''} disabled={patch.isPending} onChange={(e) => { setError(null); patch.mutate({ campaign_id: e.target.value || null }); }}
              hint="Only attributed orders count towards ROAS.">
              <option value="">Unattributed</option>
              {(campaigns.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            {o.campaign_id ? <Link className="text-sm text-cobalt hover:underline" to={`${campaignsBase}/${o.campaign_id}`}>Open campaign{o.campaign_name ? `: ${o.campaign_name}` : ''}</Link> : null}
            {o.lead_id ? <p><Link className="text-sm text-cobalt hover:underline" to={`${leadsBase}/${o.lead_id}`}>Open the linked lead</Link></p> : null}
            {o.notes ? <p className="whitespace-pre-wrap text-sm text-ink">{o.notes}</p> : null}
            <p className="text-xs text-muted">Counts as revenue: <span className="font-semibold text-ink">{o.counted ? 'yes' : 'no'}</span> (only paid, non-cancelled orders count).</p>
          </Card>
        </div>
      </div>

      <Modal open={editItems !== null} onClose={() => setEditItems(null)} title="Edit items"
        footer={<><Button variant="secondary" onClick={() => setEditItems(null)}>Cancel</Button><Button loading={saveItems.isPending} onClick={() => { setError(null); if (editItems) saveItems.mutate(editItems); }}>Save items</Button></>}>
        {editItems ? <ItemsEditor items={editItems} products={products.data ?? []} onChange={setEditItems} /> : null}
      </Modal>
      <Modal open={refundOpen} onClose={() => setRefundOpen(false)} title="Record a refund"
        footer={<><Button variant="secondary" onClick={() => setRefundOpen(false)}>Cancel</Button><Button loading={refund.isPending} onClick={() => { setError(null); refund.mutate(); }}>Record refund</Button></>}>
        <div className="space-y-4">
          <Input label={`Amount (${o.currency})`} inputMode="decimal" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} hint={`Up to ${money(remaining)} remains refundable.`} />
          <Input label="Reason (optional)" maxLength={500} value={refundReason} onChange={(e) => setRefundReason(e.target.value)} />
        </div>
      </Modal>
      <Modal open={deleting} onClose={() => setDeleting(false)} title="Delete this order?" footer={<><Button variant="secondary" onClick={() => setDeleting(false)}>Cancel</Button><Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>Delete order</Button></>}>
        <p className="text-sm text-ink">The order, its items and its refunds will be permanently deleted and removed from every report. Consider setting it to Cancelled instead.</p>
      </Modal>
    </>
  );
}
