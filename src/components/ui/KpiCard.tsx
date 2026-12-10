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
    <Card className="min-w-0 max-w-full overflow-hidden p-3 sm:p-4 md:p-5">
      <div className="flex min-w-0 items-start justify-between gap-2">
        <p className="min-w-0 break-words text-[11px] font-semibold uppercase tracking-wider text-muted sm:text-xs">{label}</p>
        {icon ? (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cobalt-subtle text-cobalt">
            <Icon name={icon} className="text-[18px]" />
          </span>
        ) : null}
      </div>
      {loading ? (
        <Skeleton className="mt-3 h-8 w-20" />
      ) : (
        <p className="mt-2 min-w-0 max-w-full break-words [overflow-wrap:anywhere] font-display text-2xl font-bold leading-tight tabular-nums text-navy sm:text-3xl">{value}</p>
      )}
      {hint ? <p className="mt-1 min-w-0 break-words text-xs text-muted">{hint}</p> : null}
    </Card>
  );
}
