import { cn } from '@/lib/utils';

interface LogoProps {
  /** "light" is for navy backgrounds. */
  tone?: 'dark' | 'light';
  variant?: 'full' | 'mark';
  className?: string;
}

export function Logo({ tone = 'dark', variant = 'full', className }: LogoProps) {
  const tile = tone === 'light' ? '#3158D5' : '#101B35';
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <svg viewBox="0 0 40 40" className="h-9 w-9 shrink-0" aria-hidden="true">
        <rect width="40" height="40" rx="10" fill={tile} />
        <path d="M7 24h6l4-10 5 14 4-9h7" fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="33" cy="19" r="2.4" fill="#14A6A0" />
      </svg>
      {variant === 'full' ? (
        <span className={cn('font-display text-[15px] font-extrabold uppercase tracking-[0.12em]', tone === 'light' ? 'text-white' : 'text-navy')}>
          Aderova <span className={tone === 'light' ? 'text-[#9DB2FF]' : 'text-cobalt'}>Pulse</span>
        </span>
      ) : (
        <span className="sr-only">Aderova Pulse</span>
      )}
    </span>
  );
}
