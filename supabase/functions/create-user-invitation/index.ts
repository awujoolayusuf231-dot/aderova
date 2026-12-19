import { createClient } from 'npm:@supabase/supabase-js@2';

type InviteRole = 'agency_admin' | 'agency_staff' | 'client_owner' | 'client_member';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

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

function inviteErrorStatus(code: string | undefined): number {
  if (code === '42501') return 403;
  if (code === '23505') return 409;
  return 400;
}

function isDuplicateAccount(code: string | undefined, message: string): boolean {
  return code === 'email_exists' || code === 'identity_already_exists' || code === 'user_already_exists' || /already\s+(registered|exists)/i.test(message);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (Number(req.headers.get('content-length') ?? 0) > 16_384) return json({ error: 'request_too_large' }, 413);

  const body: unknown = await req.json().catch(() => null);
  if (typeof body !== 'object' || body === null) return json({ error: 'invalid_request' }, 400);
  const input = body as Record<string, unknown>;
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const fullName = typeof input.fullName === 'string' ? input.fullName.trim() : '';
  const password = typeof input.initialPassword === 'string' ? input.initialPassword : '';
  const orgId = typeof input.orgId === 'string' ? input.orgId : '';
  const role = input.role;
  const permissions = input.permissions;
  const validRoles: InviteRole[] = ['agency_admin', 'agency_staff', 'client_owner', 'client_member'];

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'invalid_email', message: 'Enter a valid email address.' }, 400);
  if (fullName.length < 1 || fullName.length > 160) return json({ error: 'invalid_name', message: 'Enter a name between 1 and 160 characters.' }, 400);
  if (password.length < 10 || password.length > 128) return json({ error: 'invalid_password', message: 'Use an initial password between 10 and 128 characters.' }, 400);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orgId)) {
    return json({ error: 'invalid_organization' }, 400);
  }
  if (typeof role !== 'string' || !validRoles.includes(role as InviteRole)) return json({ error: 'invalid_role' }, 400);
  if (!isRecord(permissions)) {
    return json({ error: 'invalid_permissions' }, 400);
  }

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  const adminKey = serviceKey();
  const authorization = req.headers.get('Authorization') ?? '';
  if (!url || !anonKey || !adminKey) return json({ error: 'server_not_configured' }, 503);
  if (!authorization.startsWith('Bearer ')) return json({ error: 'unauthorized' }, 401);

  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: callerData, error: callerError } = await caller.auth.getUser();
  if (callerError || !callerData.user) return json({ error: 'unauthorized' }, 401);

  const { data: invitations, error: invitationError } = await caller.rpc('create_invitation', {
    p_org: orgId,
    p_email: email,
    p_role: role,
    p_module_permissions: permissions,
  });
  if (invitationError) {
    return json({ error: 'invitation_rejected', message: invitationError.message }, inviteErrorStatus(invitationError.code));
  }
  const invitation = invitations?.[0];
  if (!invitation) return json({ error: 'invitation_not_created' }, 500);

  const admin = createClient(url, adminKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
    app_metadata: { must_change_password: true },
  });

  let accountCreated = false;
  if (createError) {
    if (!isDuplicateAccount(createError.code, createError.message)) {
      const { error: revokeError } = await caller.from('invitations').update({ status: 'revoked' }).eq('id', invitation.out_invitation_id);
      if (revokeError) console.error('Failed to revoke invitation after account creation failure.', revokeError);
      return json({ error: 'account_creation_failed', message: 'The account could not be created, so no invitation was sent.' }, 502);
    }
  } else if (created.user) {
    accountCreated = true;
  } else {
    const { error: revokeError } = await caller.from('invitations').update({ status: 'revoked' }).eq('id', invitation.out_invitation_id);
    if (revokeError) console.error('Failed to revoke invitation after account creation returned no user.', revokeError);
    return json({ error: 'account_creation_failed', message: 'The account could not be created, so no invitation was sent.' }, 502);
  }

  return json({
    invitation_id: invitation.out_invitation_id,
    token: invitation.out_token,
    expires_at: invitation.out_expires_at,
    account_created: accountCreated,
  }, 201);
});
