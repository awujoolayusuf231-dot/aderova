import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { StatusPill, type PillTone } from '@/components/ui/StatusPill';
import { LEAD_STATUS_LABELS } from '@/lib/format';
import type { LeadStatus } from '@/types/database';

export const LEAD_TONE: Record<LeadStatus, PillTone> = {
  new: 'info', contacted: 'neutral', qualified: 'teal', follow_up: 'warning', won: 'success', lost: 'danger',
};

export function LeadStatusPill({ status }: { status: LeadStatus }) {
  return <StatusPill tone={LEAD_TONE[status]}>{LEAD_STATUS_LABELS[status]}</StatusPill>;
}

export function isOverdue(followUpAt: string | null, status: LeadStatus): boolean {
  return followUpAt !== null && status !== 'won' && status !== 'lost' && new Date(followUpAt).getTime() < Date.now();
}

/** Asks why a lead was lost (optional) before saving the change. */
export function LostReasonModal({ open, busy, onCancel, onConfirm }: { open: boolean; busy: boolean; onCancel: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState('');
  return (
    <Modal open={open} onClose={onCancel} title="Mark lead as lost">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onConfirm(reason.trim()); }}>
        <Input label="Reason (optional)" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} hint="For example: price, no response, chose a competitor." />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onCancel}>Cancel</Button>
          <Button type="submit" variant="danger" loading={busy}>Mark as lost</Button>
        </div>
      </form>
    </Modal>
  );
}
