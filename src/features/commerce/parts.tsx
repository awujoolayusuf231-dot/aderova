import { StatusPill, type PillTone } from '@/components/ui/StatusPill';
import { FULFILMENT_LABELS, PAYMENT_LABELS } from '@/lib/format';
import type { FulfilmentStatus, PaymentStatus } from '@/types/database';

const PAY: Record<PaymentStatus, PillTone> = { pending: 'warning', paid: 'success', failed: 'danger' };
const FUL: Record<FulfilmentStatus, PillTone> = { pending: 'neutral', processing: 'info', shipped: 'info', delivered: 'success', cancelled: 'danger' };

export const PaymentPill = ({ status }: { status: PaymentStatus }) => <StatusPill tone={PAY[status]}>{PAYMENT_LABELS[status]}</StatusPill>;
export const FulfilmentPill = ({ status }: { status: FulfilmentStatus }) => <StatusPill tone={FUL[status]}>{FULFILMENT_LABELS[status]}</StatusPill>;
export const AttributionPill = ({ status }: { status: 'attributed' | 'unattributed' }) => (
  <StatusPill tone={status === 'attributed' ? 'teal' : 'neutral'}>{status === 'attributed' ? 'Attributed' : 'Unattributed'}</StatusPill>
);
