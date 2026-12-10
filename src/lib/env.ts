import { z } from 'zod';

const schema = z.object({
  VITE_SUPABASE_URL: z.string().url(),
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
});

const parsed = schema.safeParse(import.meta.env);

/** Validated public configuration, or null when something is missing or malformed. */
export const env = parsed.success ? parsed.data : null;

/** Names of the variables that failed validation, for the setup screen. */
export const envProblems: string[] = parsed.success
  ? []
  : parsed.error.issues.map((i) => String(i.path[0] ?? 'unknown'));
