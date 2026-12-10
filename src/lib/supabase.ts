import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import { env } from './env';

// When configuration is missing, main.tsx shows a setup screen and never mounts the app,
// so these placeholders are never used for a real request.
export const supabase = createClient<Database>(
  env?.VITE_SUPABASE_URL ?? 'http://localhost:54321',
  env?.VITE_SUPABASE_PUBLISHABLE_KEY ?? 'missing-publishable-key-placeholder',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } },
);
