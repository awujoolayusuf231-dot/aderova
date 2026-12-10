import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { useCampaigns } from '@/features/campaigns/api';
import { useClients } from '@/features/clients/api';
import { refreshLeadData, updateLead, useLead } from '@/features/leads/api';
import { errorMessage } from '@/lib/errors';
import { formatMoney, FULFILMENT_LABELS, PAYMENT_LABELS, toISODate } from '@/lib/format';
import type { FulfilmentStatus, PaymentStatus } from '@/types/database';
import { createOrder, refreshCommerceData, useProducts } from './api';
import { draftsToInputs, ItemsEditor, itemsSubtotal, newDraftItem, type DraftItem } from './ItemsEditor';

interface OrderFormPageProps {
  base: string;
  clientId?: string;
  agencyMode: boolean;
}

export function OrderFormPage({ base, clientId, agencyMode }: OrderFormPageProps) {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const clients = useClients();
  const leadParam = search.get('lead') ?? '';
  const lead = useLead(leadParam || undefined);

  const [client, setClient] = useState(clientId ?? search.get('client') ?? '');
  const [customerName, setCustomerName] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [orderDate, setOrderDate] = useState(toISODate(new Date()));
  const [payment, setPayment] = useState<PaymentStatus>('pending');
  const [fulfilment, setFulfilment] = useState<FulfilmentStatus>('pending');
  const [campaignId, setCampaignId] = useState('');
  const [discount, setDiscount] = useState('');
  const [shipping, setShipping] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<DraftItem[]>([newDraftItem()]);
  const [markWon, setMarkWon] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // A linked lead pre-fills the client, customer and campaign once.
  const [prefilled, setPrefilled] = useState(false);
  useEffect(() => {
    if (prefilled || !lead.data) return;
    setClient(lead.data.client_org_id);
    setCustomerName(lead.data.customer_name);
    setCampaignId(lead.data.campaign_id ?? '');
    setPrefilled(true);
  }, [lead.data, prefilled]);

  const products = useProducts(client || undefined);
  const campaigns = useCampaigns(client || undefined);
  const currency = (clients.data ?? []).find((c) => c.id === client)?.base_currency ?? 'USD';
  const totals = useMemo(() => itemsSubtotal(items, products.data ?? []), [items, products.data]);
  const disc = Number(discount.replace(/,/g, '')) || 0;
  const ship = Number(shipping.replace(/,/g, '')) || 0;
  const total = totals.revenue - disc + ship;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!client) return setError('Choose a client.');
    if (customerName.trim().length < 2) return setError("Enter the customer's name.");
    if (disc < 0 || ship < 0) return setError('Discount and shipping must be 0 or more.');
    setSaving(true);
    try {
      const id = await createOrder({
        clientId: client, customerName: customerName.trim(), orderNumber: orderNumber.trim(),
        customerId: lead.data?.customer_id ?? null, leadId: lead.data?.id ?? null, campaignId: campaignId || null,
        orderDate, payment, fulfilment, discount: disc, shipping: ship, notes: notes.trim(), items: draftsToInputs(items),
      });
      if (lead.data && markWon && payment === 'paid' && lead.data.status !== 'won') {
        try { await updateLead(lead.data.id, { status: 'won' }); } catch { /* the order is saved; the lead can be updated manually */ }
      }
      await refreshCommerceData(queryClient);
      await refreshLeadData(queryClient);
      navigate(`${base}/${id}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Link to={base} className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-cobalt hover:underline"><Icon name="arrow_back" className="text-[18px]" /> Sales & Orders</Link>
      <PageHeader title="New order" description={`Amounts are in the client's reporting currency (${currency}).`} />
      <Card className="max-w-4xl p-4 md:p-6">
        <form onSubmit={(e) => void submit(e)} noValidate className="space-y-5">
          {lead.data ? <p className="rounded-lg bg-cobalt-subtle p-3 text-sm text-ink">Linked to lead <span className="font-semibold">{lead.data.customer_name}</span>.</p> : null}
          {agencyMode && !lead.data ? (
            <Select label="Client" value={client} onChange={(e) => { setClient(e.target.value); setCampaignId(''); setItems([newDraftItem()]); }}>
              <option value="">Choose a client</option>
              {(clients.data ?? []).filter((c) => c.status === 'active').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          ) : null}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input label="Customer name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
            <Input label="Order number (optional)" value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} hint="Leave blank to generate one." />
            <Input label="Order date" type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} />
            <Select label="Campaign (attribution)" value={campaignId} onChange={(e) => setCampaignId(e.target.value)} disabled={!client} hint="Orders without a campaign are shown as unattributed.">
              <option value="">Unattributed</option>
              {(campaigns.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <Select label="Payment status" value={payment} onChange={(e) => setPayment(e.target.value as PaymentStatus)}>
              {Object.entries(PAYMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
            <Select label="Fulfilment status" value={fulfilment} onChange={(e) => setFulfilment(e.target.value as FulfilmentStatus)}>
              {Object.entries(FULFILMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </div>

          <div>
            <h2 className="mb-2 text-sm font-semibold text-navy">Items</h2>
            <ItemsEditor items={items} products={products.data ?? []} onChange={setItems} />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input label={`Discount (${currency})`} inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} />
            <Input label={`Shipping charged to the customer (${currency})`} inputMode="decimal" value={shipping} onChange={(e) => setShipping(e.target.value)} />
          </div>
          <div className="rounded-lg bg-cloud p-3 text-sm">
            <p className="flex justify-between"><span className="text-muted">Items</span><span>{formatMoney(totals.revenue, currency)}</span></p>
            <p className="flex justify-between"><span className="text-muted">Order total</span><span className="font-semibold text-navy">{formatMoney(total, currency)}</span></p>
            <p className="flex justify-between"><span className="text-muted">Product cost</span><span>{formatMoney(totals.cost, currency)}</span></p>
          </div>
          <div>
            <label htmlFor="order-notes" className="mb-1.5 block text-sm font-medium text-ink">Notes (optional)</label>
            <textarea id="order-notes" rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} className="block w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-base text-ink focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt-ring md:text-sm" />
          </div>
          {lead.data && lead.data.status !== 'won' ? <Checkbox label="Mark the linked lead as won when the order is paid" checked={markWon} onChange={(e) => setMarkWon(e.target.checked)} /> : null}
          {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <LinkButton to={base} variant="secondary">Cancel</LinkButton>
            <Button type="submit" loading={saving}>Create order</Button>
          </div>
        </form>
      </Card>
    </>
  );
}
