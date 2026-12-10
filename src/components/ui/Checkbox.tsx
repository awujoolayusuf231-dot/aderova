import type { ComponentPropsWithRef } from 'react';

type CheckboxProps = Omit<ComponentPropsWithRef<'input'>, 'type'> & { label: string; description?: string };

export function Checkbox({ label, description, ...rest }: CheckboxProps) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg p-2 hover:bg-cloud">
      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-cobalt" {...rest} />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{label}</span>
        {description ? <span className="block text-xs text-muted">{description}</span> : null}
      </span>
    </label>
  );
}
