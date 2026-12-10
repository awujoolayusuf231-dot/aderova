import type { ReactNode } from 'react';
import { Card } from '@/components/ui/Card';
import { Logo } from '@/components/ui/Logo';

/** Centered full-screen card used for setup, sign-in problems, 404 and access-denied states. */
export function StatusScreen({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-cloud px-4 py-10">
      <Logo className="mb-6" />
      <Card className="w-full max-w-md">{children}</Card>
    </div>
  );
}
