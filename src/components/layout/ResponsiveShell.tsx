import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { Logo } from '@/components/ui/Logo';
import { Button } from '@/components/ui/Button';
import { cn, initials } from '@/lib/utils';
import type { NavItem } from '@/app/navigation';

interface ResponsiveShellProps {
  /** Route prefix, e.g. "/agency" or "/portal/acme". */
  base: string;
  items: NavItem[];
  workspaceLabel: string;
  roleLabel: string;
  userName: string;
  userEmail: string;
  onSignOut: () => void;
  headerExtra?: ReactNode;
  outletContext?: unknown;
}

const toPath = (base: string, path: string) => (path ? `${base}/${path}` : base);

/**
 * >=1024px: full sidebar; 768-1023px: compact rail; <768px: bottom navigation.
 * All navigation and sheet surfaces keep touch-sized targets and safe-area spacing.
 */
export function ResponsiveShell({ base, items, workspaceLabel, roleLabel, userName, userEmail, onSignOut, headerExtra, outletContext }: ResponsiveShellProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();

  useEffect(() => setMoreOpen(false), [location.pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  const primary = items.filter((i) => i.primary);
  const secondary = items.filter((i) => !i.primary);

  const sidebarLink = ({ isActive }: { isActive: boolean }) =>
    cn('flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
      isActive ? 'bg-white/10 text-white' : 'text-white/70 hover:bg-white/5 hover:text-white');
  const railLink = ({ isActive }: { isActive: boolean }) =>
    cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition-colors',
      isActive ? 'bg-white/10 text-white' : 'text-white/70 hover:bg-white/5 hover:text-white');
  const bottomLink = ({ isActive }: { isActive: boolean }) =>
    cn('flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium',
      isActive ? 'text-cobalt' : 'text-muted');

  return (
    <div className="min-h-dvh w-full min-w-0 overflow-x-clip bg-cloud text-ink">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-navy lg:flex">
        <div className="px-5 pb-4 pt-6"><Logo tone="light" /></div>
        <nav aria-label="Main" className="flex-1 space-y-0.5 overflow-y-auto overscroll-contain px-3 pb-4">
          {items.map((item) => (
            <NavLink key={item.id} to={toPath(base, item.path)} end={item.path === ''} className={sidebarLink}>
              <Icon name={item.icon} />{item.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-white/10 p-4">
          <p className="truncate text-sm font-semibold text-white">{userName}</p>
          <p className="truncate text-xs text-white/60">{roleLabel}</p>
        </div>
      </aside>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[72px] flex-col items-center bg-navy py-4 md:flex lg:hidden">
        <Logo tone="light" variant="mark" />
        <nav aria-label="Main" className="mt-5 flex flex-1 flex-col items-center gap-1 overflow-y-auto overscroll-contain">
          {items.map((item) => (
            <NavLink key={item.id} to={toPath(base, item.path)} end={item.path === ''} className={railLink} aria-label={item.label} title={item.label}>
              <Icon name={item.icon} />
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="min-w-0 pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0 md:pl-[72px] lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <div className="flex min-h-14 w-full min-w-0 items-center gap-2 px-3 sm:gap-3 sm:px-4 md:px-6 lg:px-8">
            <Logo variant="mark" className="shrink-0 md:hidden" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-navy">{workspaceLabel}</p>
              <p className="truncate text-xs text-muted">{roleLabel}</p>
            </div>
            {headerExtra ? <div className="flex shrink-0 items-center gap-1">{headerExtra}</div> : null}
            <div className="hidden shrink-0 items-center gap-3 md:flex">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-cobalt-subtle text-sm font-semibold text-cobalt" aria-hidden="true">
                {initials(userName, userEmail)}
              </span>
              <div className="hidden min-w-0 lg:block">
                <p className="max-w-[200px] truncate text-sm font-medium text-ink">{userName}</p>
                <p className="max-w-[200px] truncate text-xs text-muted">{userEmail}</p>
              </div>
              <Button variant="ghost" className="!px-2.5" onClick={onSignOut} aria-label="Sign out" title="Sign out">
                <Icon name="logout" />
              </Button>
            </div>
          </div>
        </header>
        <main className="mx-auto w-full min-w-0 max-w-[1400px] px-3 py-4 sm:px-4 sm:py-5 md:px-6 lg:px-8 lg:py-8">
          <Outlet context={outletContext} />
        </main>
      </div>

      <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white md:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <ul className="mx-auto flex max-w-lg items-stretch justify-around">
          {primary.map((item) => (
            <li key={item.id} className="min-w-0 flex-1">
              <NavLink to={toPath(base, item.path)} end={item.path === ''} className={bottomLink}>
                <Icon name={item.icon} /><span className="max-w-full truncate">{item.short ?? item.label}</span>
              </NavLink>
            </li>
          ))}
          <li className="min-w-0 flex-1">
            <button type="button" onClick={() => setMoreOpen(true)} aria-haspopup="dialog" aria-expanded={moreOpen}
              className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium text-muted">
              <Icon name="menu" />More
            </button>
          </li>
        </ul>
      </nav>

      {moreOpen ? (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="More navigation">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-navy/50" onClick={() => setMoreOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-2xl bg-white p-4 shadow-modal"
            style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold text-navy">More</h2>
              <Button variant="ghost" className="!px-2.5" aria-label="Close menu" onClick={() => setMoreOpen(false)}><Icon name="close" /></Button>
            </div>
            <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
              {secondary.map((item) => (
                <NavLink key={item.id} to={toPath(base, item.path)}
                  className={({ isActive }) => cn('flex min-h-12 min-w-0 items-center gap-2.5 rounded-lg border px-3 text-sm font-medium',
                    isActive ? 'border-cobalt bg-cobalt-subtle text-cobalt' : 'border-line text-ink')}>
                  <Icon name={item.icon} className="shrink-0 text-[20px]" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{userName}</p>
                <p className="truncate text-xs text-muted">{userEmail}</p>
              </div>
              <Button variant="secondary" icon="logout" onClick={onSignOut}>Sign out</Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
