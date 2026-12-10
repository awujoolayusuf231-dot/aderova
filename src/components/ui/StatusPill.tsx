import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type PillTone = 'success' | 'info' | 'warning' | 'danger' | 'teal' | 'neutral';

const tones: Record<PillTone, string> = {
  success: 'bg-success-subtle text-success',
  info: 'bg-cobalt-subtle text-cobalt',
  warning: 'bg-warning-subtle text-warning',
  danger: 'bg-danger-subtle text-danger',
  teal: 'bg-teal-subtle text-teal',
  neutral: 'bg-cloud text-muted',
};

export function StatusPill({ tone = 'neutral', children }: { tone?: PillTone; children: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold', tones[tone])}>
      {children}
    </span>
  );
}
