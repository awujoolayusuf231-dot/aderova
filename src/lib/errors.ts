/** Turns database and network errors into messages that are safe and useful to show. */
export function errorMessage(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message: unknown }).message)
        : String(err);
  const m = raw.toLowerCase();
  if (m.includes('row-level security') || m.includes('permission denied') || m.includes('not allowed')) {
    return "You don't have permission to do that.";
  }
  if (m.includes('failed to fetch') || m.includes('networkerror')) {
    return 'Could not reach the server. Check your connection and try again.';
  }
  // Our own database exceptions are short, readable sentences; anything technical is replaced.
  const technical = ['violates', 'relation ', 'column ', 'function ', 'syntax', 'constraint', 'jwt'];
  if (raw.length <= 140 && !technical.some((t) => m.includes(t))) return raw.charAt(0).toUpperCase() + raw.slice(1);
  return 'Something went wrong. Please try again.';
}
