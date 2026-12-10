import type { ReactNode } from 'react';
import { Card } from './Card';
import { Icon } from './Icon';
import { Skeleton } from './Skeleton';

interface KpiCardProps {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: string;
  loading?: boolean;
}

export function KpiCard({ label, value, hint, icon, loading }: KpiCardProps) {
  return (
    <Card className="p-4 md:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">{label}</p>
        {icon ? (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cobalt-subtle text-cobalt">
            <Icon name={icon} className="text-[18px]" />
          </span>
        ) : null}
      </div>
      {loading ? (
        <Skeleton className="mt-3 h-8 w-20" />
      ) : (
        <p className="mt-2 font-display text-3xl font-bold text-navy">{value}</p>
      )}
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </Card>
  );
}
