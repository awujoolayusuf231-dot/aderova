import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import type { ProductRow } from '@/types/database';
import type { OrderItemInput } from './api';

export interface DraftItem {
  key: string;
  productId: string;
  name: string;
  quantity: string;
  price: string;
  cost: string;
}

export const newDraftItem = (): DraftItem => ({ key: crypto.randomUUID(), productId: '', name: '', quantity: '1', price: '', cost: '' });

export function draftsToInputs(items: DraftItem[]): OrderItemInput[] {
  return items.map((i) => {
    const quantity = Number(i.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) throw new Error('Quantity must be a whole number of 1 or more.');
    const price = i.price.trim() === '' ? undefined : Number(i.price.replace(/,/g, ''));
    const cost = i.cost.trim() === '' ? undefined : Number(i.cost.replace(/,/g, ''));
    if ((price !== undefined && !(price >= 0)) || (cost !== undefined && !(cost >= 0))) throw new Error('Prices and costs must be numbers of 0 or more.');
    if (!i.productId && !i.name.trim()) throw new Error('Every item needs a product or a name.');
    if (!i.productId && price === undefined) throw new Error('Enter a price for each custom item.');
    return { product_id: i.productId || undefined, name: i.name.trim() || undefined, quantity, unit_price: price, unit_cost: cost };
  });
}

export function itemsSubtotal(items: DraftItem[], products: ProductRow[]): { revenue: number; cost: number } {
  let revenue = 0;
  let cost = 0;
  for (const i of items) {
    const p = products.find((x) => x.id === i.productId);
    const q = Number(i.quantity) || 0;
    const price = i.price.trim() === '' ? (p?.selling_price ?? 0) : Number(i.price.replace(/,/g, '')) || 0;
    const unitCost = i.cost.trim() === '' ? (p?.cost_price ?? 0) : Number(i.cost.replace(/,/g, '')) || 0;
    revenue += q * price;
    cost += q * unitCost;
  }
  return { revenue, cost };
}

interface ItemsEditorProps {
  items: DraftItem[];
  products: ProductRow[];
  onChange: (items: DraftItem[]) => void;
}

/** One row per line item. Choosing a product pre-fills its price and cost (both stay editable). */
export function ItemsEditor({ items, products, onChange }: ItemsEditorProps) {
  const update = (key: string, patch: Partial<DraftItem>) => onChange(items.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const pick = (key: string, productId: string) => {
    const p = products.find((x) => x.id === productId);
    update(key, { productId, name: p ? p.name : '', price: p ? String(p.selling_price) : '', cost: p ? String(p.cost_price) : '' });
  };
  return (
    <div className="space-y-3">
      {items.map((item, idx) => (
        <fieldset key={item.key} className="rounded-lg border border-line p-3">
          <legend className="px-1 text-xs font-semibold text-muted">Item {idx + 1}</legend>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
            {products.length > 0 ? (
              <div className="col-span-2 md:col-span-2">
                <Select label="Product" value={item.productId} onChange={(e) => pick(item.key, e.target.value)}>
                  <option value="">Custom item</option>
                  {products.filter((p) => p.is_active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
              </div>
            ) : null}
            <div className={products.length > 0 ? 'col-span-2 md:col-span-2' : 'col-span-2 md:col-span-4'}>
              <Input label="Name" value={item.name} onChange={(e) => update(item.key, { name: e.target.value })} disabled={Boolean(item.productId)} />
            </div>
            <Input label="Qty" inputMode="numeric" value={item.quantity} onChange={(e) => update(item.key, { quantity: e.target.value })} />
            <Input label="Unit price" inputMode="decimal" value={item.price} onChange={(e) => update(item.key, { price: e.target.value })} />
            <Input label="Unit cost" inputMode="decimal" value={item.cost} onChange={(e) => update(item.key, { cost: e.target.value })} hint="Your cost, for profit reports" />
          </div>
          {items.length > 1 ? (
            <div className="mt-2 flex justify-end">
              <Button variant="ghost" className="!min-h-9 hover:!text-danger" icon="delete" onClick={() => onChange(items.filter((i) => i.key !== item.key))}>Remove item</Button>
            </div>
          ) : null}
        </fieldset>
      ))}
      <Button variant="secondary" icon="add" onClick={() => onChange([...items, newDraftItem()])}>Add item</Button>
    </div>
  );
}
