import { StatusScreen } from '@/components/layout/StatusScreen';
import { EmptyState } from '@/components/ui/EmptyState';

export function ConfigError({ problems }: { problems: string[] }) {
  return (
    <StatusScreen>
      <EmptyState
        icon="settings_alert"
        title="Configuration needed"
        description="Aderova Pulse can't reach its backend yet. Copy .env.example to .env.local and set the values below, then restart the dev server."
        action={
          <ul className="space-y-1 text-left font-mono text-xs text-danger">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        }
      />
    </StatusScreen>
  );
}
