import { useId, type ComponentPropsWithRef } from 'react';
import { cn } from '@/lib/utils';

type SelectProps = ComponentPropsWithRef<'select'> & { label: string; error?: string; hint?: string };

export function Select({ label, error, hint, id, className, children, ...rest }: SelectProps) {
  const autoId = useId();
  const selectId = id ?? autoId;
  const describedBy = error ? `${selectId}-error` : hint ? `${selectId}-hint` : undefined;
  return (
    <div>
      <label htmlFor={selectId} className="mb-1.5 block text-sm font-medium text-ink">{label}</label>
      <select
        id={selectId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          'block min-h-11 w-full rounded-lg border bg-white px-3 text-base text-ink focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt-ring disabled:bg-cloud disabled:text-muted md:text-sm',
          error ? 'border-danger' : 'border-line-strong',
          className,
        )}
        {...rest}
      >
        {children}
      </select>
      {error ? <p id={`${selectId}-error`} className="mt-1.5 text-sm text-danger">{error}</p> : hint ? <p id={`${selectId}-hint`} className="mt-1.5 text-sm text-muted">{hint}</p> : null}
    </div>
  );
}
