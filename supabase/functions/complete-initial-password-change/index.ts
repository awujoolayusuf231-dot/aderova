import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

function serviceKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  try {
    const keys: unknown = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    return typeof keys === 'object' && keys !== null && 'default' in keys && typeof keys.default === 'string'
      ? keys.default
      : '';
  } catch {
    return '';
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (Number(req.headers.get('content-length') ?? 0) > 16_384) return json({ error: 'request_too_large' }, 413);

  const body: unknown = await req.json().catch(() => null);
  if (typeof body !== 'object' || body === null) return json({ error: 'invalid_request' }, 400);
  const input = body as Record<string, unknown>;
  const currentPassword = typeof input.currentPassword === 'string' ? input.currentPassword : '';
  const newPassword = typeof input.newPassword === 'string' ? input.newPassword : '';
  if (currentPassword.length > 128 || newPassword.length < 10 || newPassword.length > 128) {
    return json({ error: 'invalid_password', message: 'Use a new password between 10 and 128 characters.' }, 400);
  }
  if (currentPassword && currentPassword === newPassword) {
    return json({ error: 'password_unchanged', message: 'Choose a password different from your initial password.' }, 400);
  }

  const url = Deno.env.get('SUPABASE_URL');
  const adminKey = serviceKey();
  const authorization = req.headers.get('Authorization') ?? '';
  if (!url || !adminKey) return json({ error: 'server_not_configured' }, 503);
  if (!authorization.startsWith('Bearer ')) return json({ error: 'unauthorized' }, 401);

  const accessToken = authorization.slice('Bearer '.length).trim();
  if (!accessToken) return json({ error: 'unauthorized' }, 401);

  // Validate asymmetric Supabase JWTs through JWKS claims verification, then
  // load the authoritative user record with the service-role client.
  const verifier = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? adminKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: claimsData, error: claimsError } = await verifier.auth.getClaims(accessToken);
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== 'string' || !userId) {
    return json({ error: 'unauthorized', message: 'Your invitation session is no longer valid. Reopen the latest invitation link.' }, 401);
  }

  const admin = createClient(url, adminKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: userData, error: userError } = await admin.auth.admin.getUserById(userId);
  const user = userData?.user;
  if (userError || !user) return json({ error: 'unauthorized', message: 'The invited account could not be verified.' }, 401);
  if (user.app_metadata?.must_change_password !== true) return json({ error: 'password_change_not_required' }, 409);

  // A valid authenticated session from the invitation email's one-time sign-in link
  // is sufficient proof of mailbox ownership. This lets invitees set their own password
  // even when they never received or no longer know an initial password.
  if (currentPassword) {
    const verifierForPassword = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? adminKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: verified, error: passwordError } = await verifierForPassword.auth.signInWithPassword({
      email: user.email ?? '',
      password: currentPassword,
    });
    if (passwordError || verified.user?.id !== user.id) {
      return json({ error: 'current_password_invalid', message: 'Your initial password is incorrect.' }, 403);
    }
  } else if (!user.email_confirmed_at) {
    return json({ error: 'email_not_verified', message: 'Open the secure sign-in link sent to your invited email, then try again.' }, 403);
  }

  const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
    password: newPassword,
    app_metadata: { ...user.app_metadata, must_change_password: false },
  });
  if (updateError) return json({ error: 'password_update_failed', message: 'The password could not be updated. Try a different password.' }, 400);

  return json({ updated: true });
});
