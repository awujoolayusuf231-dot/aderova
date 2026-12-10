import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/features/auth/useAuth';
import { useClients } from '@/features/clients/api';
import { errorMessage } from '@/lib/errors';
import { EXPENSE_LABELS, formatDate, formatMoney, formatPercent, rangeFor, ratio, toISODate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ExpenseCategory, ExpenseRow, ProductRow } from '@/types/database';
import {
  createExpense, createProduct, deleteExpense, deleteProduct, refreshCommerceData, updateExpense, updateProduct, useExpenses, useProducts,
  type ExpenseInput, type ProductInput,
} from './api';
import { ProfitabilityPanel } from './ProfitabilityPanel';

type Tab = 'products' | 'expenses' | 'profitability';
const num = (v: string): number => Number(v.replace(/,/g, '').trim() || '0');

function ProductModal({ clientId, product, onClose }: { clientId: string; product: ProductRow | 'new'; onClose: () => void }) {
  const queryClient = useQueryClient();
  const p = product === 'new' ? null : product;
  const [name, setName] = useState(p?.name ?? '');
  const [category, setCategory] = useState(p?.category ?? '');
  const [sku, setSku] = useState(p?.sku ?? '');
  const [price, setPrice] = useState(p ? String(p.selling_price) : '');
  const [cost, setCost] = useState(p ? String(p.cost_price) : '');
  const [track, setTrack] = useState(p?.track_inventory ?? false);
  const [stock, setStock] = useState(p?.stock_quantity === null || p === null ? '' : String(p.stock_quantity));
  const [reorder, setReorder] = useState(p?.reorder_level === null || p === null ? '' : String(p.reorder_level));
  const [active, setActive] = useState(p?.is_active ?? true);
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      if (name.trim().length < 2) throw new Error('Enter a product name.');
      const sellingPrice = num(price);
      const costPrice = num(cost);
      if (!(sellingPrice >= 0) || !(costPrice >= 0)) throw new Error('Price and cost must be numbers of 0 or more.');
      const input: ProductInput = {
        name: name.trim(), category: category.trim() || null, sku: sku.trim() || null, selling_price: sellingPrice, cost_price: costPrice,
        track_inventory: track, stock_quantity: track && stock.trim() !== '' ? Math.trunc(num(stock)) : null,
        reorder_level: track && reorder.trim() !== '' ? Math.trunc(num(reorder)) : null, is_active: active,
      };
      if (p) await updateProduct(p.id, input); else await createProduct(clientId, input);
    },
    onSuccess: async () => { await refreshCommerceData(queryClient); onClose(); },
    onError: (e) => setError(errorMessage(e)),
  });
  return (
    <Modal open onClose={onClose} title={p ? 'Edit product' : 'Add product'}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setError(null); save.mutate(); }}>
        <Input label="Product name" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Category (optional)" value={category} onChange={(e) => setCategory(e.target.value)} />
          <Input label="SKU (optional)" value={sku} onChange={(e) => setSku(e.target.value)} />
          <Input label="Selling price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
          <Input label="Cost price" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} hint="What one unit costs you." />
        </div>
        <Checkbox label="Track inventory" description="Stock is kept by hand for now; it is not reduced automatically by orders." checked={track} onChange={(e) => setTrack(e.target.checked)} />
        {track ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="In stock" inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} />
            <Input label="Reorder at" inputMode="numeric" value={reorder} onChange={(e) => setReorder(e.target.value)} />
          </div>
        ) : null}
        <Checkbox label="Active (available when creating orders)" checked={active} onChange={(e) => setActive(e.target.checked)} />
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.isPending}>Save</Button>
        </div>
      </form>
    </Modal>
  );
}

function ExpenseModal({ clientId, expense, onClose }: { clientId: string; expense: ExpenseRow | 'new'; onClose: () => void }) {
  const queryClient = useQueryClient();
  const e0 = expense === 'new' ? null : expense;
  const [category, setCategory] = useState<ExpenseCategory>(e0?.category ?? 'delivery');
  const [amount, setAmount] = useState(e0 ? String(e0.amount) : '');
  const [date, setDate] = useState(e0?.expense_date ?? toISODate(new Date()));
  const [description, setDescription] = useState(e0?.description ?? '');
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      const value = num(amount);
      if (!(value > 0)) throw new Error('Enter an amount greater than 0.');
      const input: ExpenseInput = { category, amount: value, expense_date: date, description: description.trim() || null };
      if (e0) await updateExpense(e0.id, input); else await createExpense(clientId, input);
    },
    onSuccess: async () => { await refreshCommerceData(queryClient); onClose(); },
    onError: (err) => setError(errorMessage(err)),
  });
  return (
    <Modal open onClose={onClose} title={e0 ? 'Edit expense' : 'Add expense'}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setError(null); save.mutate(); }}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}>
            {Object.entries(EXPENSE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Input label="Amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <Input label="Description (optional)" maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.isPending}>Save</Button>
        </div>
      </form>
    </Modal>
  );
}

export function ProductsPage() {
  const { agency } = useAuth();
  const queryClient = useQueryClient();
  const clients = useClients();
  const [tab, setTab] = useState<Tab>('products');
  const [clientId, setClientId] = useState('');
  const [productEdit, setProductEdit] = useState<ProductRow | 'new' | null>(null);
  const [expenseEdit, setExpenseEdit] = useState<ExpenseRow | 'new' | null>(null);
  const [removing, setRemoving] = useState<{ kind: 'product' | 'expense'; id: string; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const range = useMemo(() => rangeFor('90d'), []);

  const products = useProducts(clientId || undefined);
  const expenses = useExpenses(clientId || undefined, range.from, range.to);
  const role = agency?.membership.role;
  const ownerOrAdmin = role === 'agency_owner' || role === 'agency_admin';
  const canWrite = ownerOrAdmin || agency?.membership.module_permissions.sales === true;
  const names = new Map((clients.data ?? []).map((c) => [c.id, c]));
  const currency = clientId ? names.get(clientId)?.base_currency : undefined;

  const remove = useMutation({
    mutationFn: async (r: { kind: 'product' | 'expense'; id: string }) => (r.kind === 'product' ? deleteProduct(r.id) : deleteExpense(r.id)),
    onSuccess: async () => { setRemoving(null); await refreshCommerceData(queryClient); },
    onError: (e) => { setRemoving(null); setError(errorMessage(e)); },
  });

  const tabBtn = (id: Tab, label: string) => (
    <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
      className={cn('min-h-10 shrink-0 rounded-md px-4 text-sm font-semibold transition-colors', tab === id ? 'bg-cobalt text-white' : 'text-muted hover:text-ink')}>{label}</button>
  );
  const needClient = <p className="p-4 text-sm text-muted md:px-5">Choose a client above to add records.</p>;

  return (
    <>
      <PageHeader title="Products & Costs" description="Products, unit costs and operating expenses. These feed the contribution calculation." />
      <div className="mb-4 sm:w-72">
        <Select label="Client" value={clientId} onChange={(e) => setClientId(e.target.value)}>
          <option value="">All clients</option>
          {(clients.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </div>
      <div role="tablist" aria-label="Sections" className="mb-4 flex gap-1 overflow-x-auto rounded-lg bg-white p-1 shadow-card ring-1 ring-line">
        {tabBtn('products', 'Products')}{tabBtn('expenses', 'Expenses')}{tabBtn('profitability', 'Profitability')}
      </div>
      {error ? <p role="alert" className="mb-3 text-sm text-danger">{error}</p> : null}

      <div role="tabpanel">
        {tab === 'products' ? (
          <Card>
            <div className="flex items-center justify-between border-b border-line px-4 py-3 md:px-5">
              <h2 className="text-base font-semibold text-navy">Products</h2>
              {canWrite ? <Button icon="add" disabled={!clientId} onClick={() => setProductEdit('new')}>Add product</Button> : null}
            </div>
            {!clientId && canWrite ? needClient : null}
            {products.isPending ? <div className="p-4"><Skeleton className="h-24" /></div> : products.isError ? <ErrorState message={errorMessage(products.error)} onRetry={() => void products.refetch()} /> : (products.data ?? []).length === 0 ? (
              <EmptyState icon="inventory_2" title="No products yet" description="Add products to pre-fill prices and costs when recording orders." />
            ) : (
              <ul className="divide-y divide-line">
                {(products.data ?? []).map((p) => {
                  const cur = names.get(p.client_org_id)?.base_currency ?? 'USD';
                  const margin = ratio(p.selling_price - p.cost_price, p.selling_price);
                  const low = p.track_inventory && p.stock_quantity !== null && p.reorder_level !== null && p.stock_quantity <= p.reorder_level;
                  return (
                    <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:px-5">
                      <div className="min-w-0 flex-1 basis-48">
                        <p className="truncate text-sm font-semibold text-ink">{p.name}{!p.is_active ? <span className="font-normal text-muted"> · inactive</span> : null}</p>
                        <p className="truncate text-xs text-muted">{[!clientId ? names.get(p.client_org_id)?.name : null, p.category, p.sku].filter(Boolean).join(' · ')}</p>
                      </div>
                      <div className="text-right text-sm"><p className="font-semibold text-navy">{formatMoney(p.selling_price, cur)}</p><p className="text-xs text-muted">cost {formatMoney(p.cost_price, cur)}{margin !== null ? ` · ${formatPercent(margin)} margin` : ''}</p></div>
                      {p.track_inventory ? <StatusPill tone={low ? 'warning' : 'neutral'}>{low ? 'Low stock: ' : 'Stock: '}{p.stock_quantity ?? '—'}</StatusPill> : null}
                      {canWrite ? (
                        <div className="flex gap-1">
                          <Button variant="ghost" className="!px-2.5" aria-label={`Edit ${p.name}`} onClick={() => setProductEdit(p)}><Icon name="edit" /></Button>
                          {ownerOrAdmin ? <Button variant="ghost" className="!px-2.5 hover:!text-danger" aria-label={`Delete ${p.name}`} onClick={() => setRemoving({ kind: 'product', id: p.id, label: p.name })}><Icon name="delete" /></Button> : null}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        ) : null}

        {tab === 'expenses' ? (
          <Card>
            <div className="flex items-center justify-between border-b border-line px-4 py-3 md:px-5">
              <div><h2 className="text-base font-semibold text-navy">Expenses</h2><p className="text-xs text-muted">Last 90 days. Amounts are in the client's reporting currency{currency ? ` (${currency})` : ''}.</p></div>
              {canWrite ? <Button icon="add" disabled={!clientId} onClick={() => setExpenseEdit('new')}>Add expense</Button> : null}
            </div>
            {!clientId && canWrite ? needClient : null}
            {expenses.isPending ? <div className="p-4"><Skeleton className="h-24" /></div> : expenses.isError ? <ErrorState message={errorMessage(expenses.error)} onRetry={() => void expenses.refetch()} /> : (expenses.data ?? []).length === 0 ? (
              <EmptyState icon="receipt" title="No expenses recorded" description="Delivery, packaging, fulfilment and payment processing fees reduce contribution." />
            ) : (
              <ul className="divide-y divide-line">
                {(expenses.data ?? []).map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:px-5">
                    <div className="min-w-0 flex-1 basis-48">
                      <p className="truncate text-sm font-semibold text-ink">{EXPENSE_LABELS[x.category]}</p>
                      <p className="truncate text-xs text-muted">{[formatDate(x.expense_date), !clientId ? names.get(x.client_org_id)?.name : null, x.description].filter(Boolean).join(' · ')}</p>
                    </div>
                    <p className="text-sm font-semibold text-navy">{formatMoney(x.amount, x.currency)}</p>
                    {canWrite ? (
                      <div className="flex gap-1">
                        <Button variant="ghost" className="!px-2.5" aria-label="Edit expense" onClick={() => setExpenseEdit(x)}><Icon name="edit" /></Button>
                        {ownerOrAdmin ? <Button variant="ghost" className="!px-2.5 hover:!text-danger" aria-label="Delete expense" onClick={() => setRemoving({ kind: 'expense', id: x.id, label: EXPENSE_LABELS[x.category] })}><Icon name="delete" /></Button> : null}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : null}

        {tab === 'profitability' ? <ProfitabilityPanel clientId={clientId || null} /> : null}
      </div>

      {productEdit && clientId ? <ProductModal key={productEdit === 'new' ? 'new' : productEdit.id} clientId={productEdit === 'new' ? clientId : productEdit.client_org_id} product={productEdit} onClose={() => setProductEdit(null)} /> : null}
      {expenseEdit && clientId ? <ExpenseModal key={expenseEdit === 'new' ? 'new' : expenseEdit.id} clientId={expenseEdit === 'new' ? clientId : expenseEdit.client_org_id} expense={expenseEdit} onClose={() => setExpenseEdit(null)} /> : null}
      <Modal open={removing !== null} onClose={() => setRemoving(null)} title={`Delete ${removing?.kind ?? ''}?`} footer={<><Button variant="secondary" onClick={() => setRemoving(null)}>Cancel</Button><Button variant="danger" loading={remove.isPending} onClick={() => { setError(null); if (removing) remove.mutate(removing); }}>Delete</Button></>}>
        <p className="text-sm text-ink">{removing?.label} will be permanently deleted. {removing?.kind === 'product' ? 'Orders that used it keep their recorded prices and costs.' : 'Reports will no longer include it.'}</p>
      </Modal>
    </>
  );
}
