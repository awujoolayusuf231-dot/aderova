import { cn } from '@/lib/utils';

interface IconProps {
  name: string;
  className?: string;
  filled?: boolean;
}

/** Material Symbols (self-hosted via the `material-symbols` package). Decorative by default. */
export function Icon({ name, className, filled }: IconProps) {
  return (
    <span
      aria-hidden="true"
      className={cn('material-symbols-outlined select-none', className)}
      style={filled ? { fontVariationSettings: "'FILL' 1" } : undefined}
    >
      {name}
    </span>
  );
}
