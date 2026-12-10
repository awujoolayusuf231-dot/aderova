import { useQuery, type QueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type {
  ExpenseCategory, ExpenseRow, FulfilmentStatus, Json, OrderItemRow, OrderOverviewRow, PaymentStatus, ProductRow, RefundRow,
} from '@/types/database';

const NOT_ALLOWED = "You don't have permission to do that.";
export const ORDER_PAGE = 25;

export function refreshCommerceData(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({
    predicate: (q) => {
      const key = String(q.queryKey[0]);
      return key === 'commerce' || key.startsWith('dash-') || key === 'leads';
    },
  });
}

export interface OrderFilters {
  clientId?: string;
  payment?: PaymentStatus | '';
  fulfilment?: FulfilmentStatus | '';
  attribution?: 'attributed' | 'unattributed' | '';
  campaignId?: string;
  leadId?: string;
  from?: string;
  to?: string;
  search?: string;
}

export function useOrders(filters: OrderFilters, page: number, pageSize = ORDER_PAGE) {
  return useQuery({
    queryKey: ['commerce', 'orders', filters, page, pageSize],
    placeholderData: (prev) => prev,
    queryFn: async (): Promise<{ rows: OrderOverviewRow[]; count: number }> => {
      let q = supabase.from('order_overview').select('*', { count: 'exact' });
      if (filters.clientId) q = q.eq('client_org_id', filters.clientId);
      if (filters.payment) q = q.eq('payment_status', filters.payment);
      if (filters.fulfilment) q = q.eq('fulfilment_status', filters.fulfilment);
      if (filters.attribution) q = q.eq('attribution_status', filters.attribution);
      if (filters.campaignId) q = q.eq('campaign_id', filters.campaignId);
      if (filters.leadId) q = q.eq('lead_id', filters.leadId);
      if (filters.from) q = q.gte('order_date', filters.from);
      if (filters.to) q = q.lte('order_date', filters.to);
      const s = (filters.search ?? '').replace(/[,()*%\\]/g, ' ').trim();
      if (s) q = q.or(`order_number.ilike.%${s}%,customer_name.ilike.%${s}%`);
      const from = page * pageSize;
      const { data, error, count } = await q.order('order_date', { ascending: false }).order('created_at', { ascending: false }).range(from, from + pageSize - 1);
      if (error) throw new Error(error.message);
      return { rows: data ?? [], count: count ?? 0 };
    },
  });
}

export function useOrder(id: string | undefined) {
  return useQuery({
    queryKey: ['commerce', 'order', id],
    enabled: Boolean(id),
    queryFn: async (): Promise<OrderOverviewRow | null> => {
      const { data, error } = await supabase.from('order_overview').select('*').eq('id', id as string).maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

export function useOrderItems(orderId: string | undefined) {
  return useQuery({
    queryKey: ['commerce', 'items', orderId],
    enabled: Boolean(orderId),
    queryFn: async (): Promise<OrderItemRow[]> => {
      const { data, error } = await supabase.from('order_items').select('*').eq('order_id', orderId as string).order('created_at');
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export function useRefunds(orderId: string | undefined) {
  return useQuery({
    queryKey: ['commerce', 'refunds', orderId],
    enabled: Boolean(orderId),
    queryFn: async (): Promise<RefundRow[]> => {
      const { data, error } = await supabase.from('refunds').select('*').eq('order_id', orderId as string).order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export function useProducts(clientId?: string) {
  return useQuery({
    queryKey: ['commerce', 'products', clientId ?? 'all'],
    queryFn: async (): Promise<ProductRow[]> => {
      let q = supabase.from('products').select('*').order('name');
      if (clientId) q = q.eq('client_org_id', clientId);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export function useExpenses(clientId: string | undefined, from: string, to: string) {
  return useQuery({
    queryKey: ['commerce', 'expenses', clientId ?? 'all', from, to],
    queryFn: async (): Promise<ExpenseRow[]> => {
      let q = supabase.from('expenses').select('*').gte('expense_date', from).lte('expense_date', to).order('expense_date', { ascending: false }).limit(500);
      if (clientId) q = q.eq('client_org_id', clientId);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export interface OrderItemInput {
  product_id?: string;
  name?: string;
  quantity: number;
  unit_price?: number;
  unit_cost?: number;
}

export interface NewOrderInput {
  clientId: string;
  customerName: string;
  orderNumber: string;
  customerId: string | null;
  leadId: string | null;
  campaignId: string | null;
  orderDate: string;
  payment: PaymentStatus;
  fulfilment: FulfilmentStatus;
  discount: number;
  shipping: number;
  notes: string;
  items: OrderItemInput[];
}

export async function createOrder(i: NewOrderInput): Promise<string> {
  const { data, error } = await supabase.rpc('create_order', {
    p_client: i.clientId,
    p_customer_name: i.customerName,
    p_items: i.items as unknown as Json,
    p_order_number: i.orderNumber || null,
    p_customer_id: i.customerId,
    p_lead_id: i.leadId,
    p_campaign_id: i.campaignId,
    p_order_date: i.orderDate,
    p_payment_status: i.payment,
    p_fulfilment_status: i.fulfilment,
    p_discount: i.discount,
    p_shipping: i.shipping,
    p_notes: i.notes || null,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function setOrderItems(orderId: string, items: OrderItemInput[]): Promise<void> {
  const { error } = await supabase.rpc('set_order_items', { p_order: orderId, p_items: items as unknown as Json });
  if (error) throw new Error(error.message);
}

export interface OrderPatch {
  payment_status?: PaymentStatus;
  fulfilment_status?: FulfilmentStatus;
  campaign_id?: string | null;
  discount_amount?: number;
  shipping_amount?: number;
  order_date?: string;
  notes?: string | null;
  customer_name?: string;
}

export async function updateOrder(id: string, patch: OrderPatch): Promise<void> {
  const { data, error } = await supabase.from('orders').update(patch).eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export async function deleteOrder(id: string): Promise<void> {
  const { data, error } = await supabase.from('orders').delete().eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export async function addRefund(orderId: string, amount: number, reason: string): Promise<void> {
  const { data: order, error: orderError } = await supabase.from('orders').select('client_org_id').eq('id', orderId).single();
  if (orderError) throw new Error(orderError.message);
  const { error } = await supabase.from('refunds').insert({ order_id: orderId, client_org_id: order.client_org_id, amount, reason: reason || null });
  if (error) throw new Error(error.message);
}

export async function deleteRefund(id: string): Promise<void> {
  const { data, error } = await supabase.from('refunds').delete().eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export type ProductInput = {
  name: string; category: string | null; sku: string | null; selling_price: number; cost_price: number;
  track_inventory: boolean; stock_quantity: number | null; reorder_level: number | null; is_active: boolean;
};

export async function createProduct(clientId: string, p: ProductInput): Promise<void> {
  const { error } = await supabase.from('products').insert({ id: crypto.randomUUID(), client_org_id: clientId, ...p });
  if (error) throw new Error(error.code === '23505' ? 'That SKU is already used for this client.' : error.message);
}

export async function updateProduct(id: string, p: ProductInput): Promise<void> {
  const { data, error } = await supabase.from('products').update(p).eq('id', id).select('id');
  if (error) throw new Error(error.code === '23505' ? 'That SKU is already used for this client.' : error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export async function deleteProduct(id: string): Promise<void> {
  const { data, error } = await supabase.from('products').delete().eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export type ExpenseInput = { category: ExpenseCategory; amount: number; expense_date: string; description: string | null };

export async function createExpense(clientId: string, e: ExpenseInput): Promise<void> {
  const { data: client, error: clientError } = await supabase.from('organizations').select('base_currency').eq('id', clientId).single();
  if (clientError) throw new Error(clientError.message);
  const { error } = await supabase.from('expenses').insert({ id: crypto.randomUUID(), client_org_id: clientId, currency: client.base_currency, ...e });
  if (error) throw new Error(error.message);
}

export async function updateExpense(id: string, e: ExpenseInput): Promise<void> {
  const { data, error } = await supabase.from('expenses').update(e).eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export async function deleteExpense(id: string): Promise<void> {
  const { data, error } = await supabase.from('expenses').delete().eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}
