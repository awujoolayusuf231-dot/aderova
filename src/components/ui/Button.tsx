import type { ButtonHTMLAttributes } from 'react';
import { Link, type LinkProps } from 'react-router';
import { cn } from '@/lib/utils';
import { Icon } from './Icon';
import { Spinner } from './Spinner';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'md' | 'lg';

const variants: Record<Variant, string> = {
  primary: 'bg-cobalt text-white hover:bg-cobalt-hover',
  secondary: 'border border-line bg-white text-ink hover:bg-cloud',
  ghost: 'text-ink hover:bg-cobalt-subtle hover:text-cobalt',
  danger: 'bg-danger text-white hover:bg-red-700',
};
const sizes: Record<Size, string> = { md: 'min-h-11 px-4 text-sm', lg: 'min-h-12 px-5 text-base' };

export function buttonClasses(variant: Variant = 'primary', size: Size = 'md', className?: string): string {
  return cn(
    'inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60',
    variants[variant],
    sizes[size],
    className,
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: string;
};

export function Button({ variant = 'primary', size = 'md', loading = false, icon, className, children, disabled, type = 'button', ...rest }: ButtonProps) {
  return (
    <button type={type} disabled={disabled || loading} className={buttonClasses(variant, size, className)} {...rest}>
      {loading ? <Spinner className="h-4 w-4" /> : icon ? <Icon name={icon} className="text-[20px]" /> : null}
      {children}
    </button>
  );
}

/** A real link styled as a button (never nest a <button> inside an <a>). */
export function LinkButton({ variant = 'primary', size = 'md', icon, className, children, ...rest }: LinkProps & { variant?: Variant; size?: Size; icon?: string }) {
  return (
    <Link className={buttonClasses(variant, size, className)} {...rest}>
      {icon ? <Icon name={icon} className="text-[20px]" /> : null}
      {children}
    </Link>
  );
}
