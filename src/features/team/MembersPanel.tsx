import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusPill } from '@/components/ui/StatusPill';
import { errorMessage } from '@/lib/errors';
import { ROLE_LABELS } from '@/lib/roles';
import { initials } from '@/lib/utils';
import type { AppRole } from '@/types/database';
import {
  inviteMember, removeMembership, revokeInvitation, sendPasswordResetEmail, updateAccountStatus, updateMembership, useInvitations, useMembers,
  type InvitationItem, type InviteResult, type Member,
} from './api';
import {
  DEFAULT_MEMBER_PERMISSIONS, PERMISSION_MODULES, fromPermissionSet, toPermissionSet, type PermissionSet,
} from './permissions';

interface MembersPanelProps {
  orgId: string;
  kind: 'agency' | 'client';
  actorRole: AppRole;
  actorUserId: string;
  title?: string;
  canInviteClientMembers?: boolean;
}

/** Roles the signed-in person may grant here. The database enforces the same rules. */
export function roleOptionsFor(kind: 'agency' | 'client', actorRole: AppRole, canInviteClientMembers = false): AppRole[] {
  if (kind === 'agency') return actorRole === 'agency_owner' ? ['agency_admin', 'agency_staff'] : [];
  if (actorRole === 'agency_owner' || actorRole === 'agency_admin') return ['client_owner', 'client_member'];
  if (actorRole === 'client_owner') return ['client_member'];
  if (actorRole === 'agency_staff' && canInviteClientMembers) return ['client_member'];
  return [];
}

const needsPermissions = (role: AppRole) => role === 'agency_staff' || role === 'client_member';

function PermissionsEditor({ value, onChange }: { value: PermissionSet; onChange: (next: PermissionSet) => void }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium text-ink">Modules they can open</legend>
      <p className="mb-2 text-xs text-muted">The overview is always available.</p>
      <div className="grid grid-cols-1 gap-0.5 sm:grid-cols-2">
        {PERMISSION_MODULES.map((m) => (
          <Checkbox
            key={m.key}
            label={m.label}
            description={m.description}
            checked={value[m.key] === true}
            onChange={(e) => onChange({ ...value, [m.key]: e.target.checked })}
          />
        ))}
      </div>
    </fieldset>
  );
}

function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <input readOnly value={link} aria-label="Invitation link" onFocus={(e) => e.currentTarget.select()} className="min-h-11 min-w-0 flex-1 rounded-lg border border-line-strong bg-cloud px-3 font-mono text-xs text-ink" />
      <Button variant="secondary" icon={copied ? 'check' : 'content_copy'} onClick={() => void copy()}>{copied ? 'Copied' : 'Copy link'}</Button>
    </div>
  );
}

function InviteResultView({ result, onDone }: { result: InviteResult; onDone: () => void }) {
  return (
    <div className="space-y-4">
      {result.accountCreated === true ? (
        <p role="status" className="rounded-lg bg-success-subtle p-3 text-sm text-ink">
          The account was created. Share the initial password with the invitee separately; it is never included in the invitation email. They must change it after signing in.
        </p>
      ) : result.accountCreated === false ? (
        <p role="status" className="rounded-lg bg-warning-subtle p-3 text-sm text-ink">
          This email already has an account. No duplicate was created and its existing password was not changed. The invitee should use their current password or request a sign-in link.
        </p>
      ) : null}
      {result.emailed ? (
        <p role="status" className="rounded-lg bg-success-subtle p-3 text-sm text-ink">
          <span className="font-semibold text-success">Invitation emailed</span> to {result.email}. It expires in 7 days.
        </p>
      ) : (
        <p role="status" className="rounded-lg bg-warning-subtle p-3 text-sm text-ink">
          <span className="font-semibold text-warning">Email isn't set up yet.</span> The invitation was created, but no email was sent. Copy the link below and send it to {result.email} yourself. It expires in 7 days.
        </p>
      )}
      <CopyLink link={result.link} />
      <p className="text-xs text-muted">This link is shown once. Anyone who has it can accept the invitation, but only while signed in with {result.email}.</p>
      <div className="flex justify-end"><Button onClick={onDone}>Done</Button></div>
    </div>
  );
}

function InviteModal({ open, onClose, orgId, roles }: { open: boolean; onClose: () => void; orgId: string; roles: AppRole[] }) {
  const queryClient = useQueryClient();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [initialPassword, setInitialPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState<AppRole>(roles[0]);
  const [perms, setPerms] = useState<PermissionSet>(DEFAULT_MEMBER_PERMISSIONS);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<InviteResult | null>(null);

  const invite = useMutation({
    mutationFn: () => {
      if (fullName.trim().length < 1 || fullName.trim().length > 160) throw new Error('Enter a name between 1 and 160 characters.');
      if (initialPassword.length < 10 || initialPassword.length > 128) throw new Error('Use an initial password between 10 and 128 characters.');
      if (initialPassword !== confirmPassword) throw new Error('The passwords do not match.');
      return inviteMember({
        orgId,
        email,
        fullName: fullName.trim(),
        initialPassword,
        role,
        permissions: needsPermissions(role) ? fromPermissionSet(perms) : {},
      });
    },
    onSuccess: (r) => {
      setInitialPassword('');
      setConfirmPassword('');
      setResult(r);
      void queryClient.invalidateQueries({ queryKey: ['invitations', orgId] });
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const close = () => {
    setFullName(''); setEmail(''); setInitialPassword(''); setConfirmPassword('');
    setError(null); setResult(null); setRole(roles[0]); setPerms(DEFAULT_MEMBER_PERMISSIONS);
    onClose();
  };

  return (
    <Modal open={open} onClose={close} title={result ? 'Invitation created' : 'Invite someone'}>
      {result ? (
        <InviteResultView result={result} onDone={close} />
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => { e.preventDefault(); setError(null); invite.mutate(); }}
        >
          <Input label="Full name" autoComplete="name" required maxLength={160} value={fullName} onChange={(e) => setFullName(e.target.value)} />
          <Input label="Email address" type="email" autoComplete="off" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input label="Initial password" type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={initialPassword} onChange={(e) => setInitialPassword(e.target.value)} hint="At least 10 characters. Share it separately; it is not emailed." />
          <Input label="Confirm initial password" type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
          {roles.length > 1 ? (
            <Select label="Role" value={role} onChange={(e) => setRole(e.target.value as AppRole)}>
              {roles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </Select>
          ) : (
            <p className="text-sm text-muted">They will join as <span className="font-medium text-ink">{ROLE_LABELS[roles[0]]}</span>.</p>
          )}
          {needsPermissions(role) ? <PermissionsEditor value={perms} onChange={setPerms} /> : null}
          {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={close}>Cancel</Button>
            <Button type="submit" loading={invite.isPending}>Send invitation</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function EditMemberModal({ member, roles, orgId, onClose, canDeactivateAccount }: {
  member: Member | null;
  roles: AppRole[];
  orgId: string;
  onClose: () => void;
  canDeactivateAccount: boolean;
}) {
  const queryClient = useQueryClient();
  const [role, setRole] = useState<AppRole>(member?.membership.role ?? roles[0]);
  const [status, setStatus] = useState<'active' | 'suspended'>(member?.membership.status ?? 'active');
  const [perms, setPerms] = useState<PermissionSet>(member ? toPermissionSet(member.membership.module_permissions) : DEFAULT_MEMBER_PERMISSIONS);
  const [error, setError] = useState<string | null>(null);
  const [accountMessage, setAccountMessage] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () =>
      updateMembership(member!.membership.id, {
        role,
        status,
        module_permissions: needsPermissions(role) ? fromPermissionSet(perms) : {},
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['members', orgId] });
      onClose();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const resetPassword = useMutation({
    mutationFn: () => sendPasswordResetEmail(member?.profile?.email ?? ''),
    onSuccess: () => setAccountMessage(`Password reset link sent to ${member?.profile?.email}.`),
    onError: (e) => setAccountMessage(errorMessage(e)),
  });

  const changeAccountStatus = useMutation({
    mutationFn: () => updateAccountStatus(member!.membership.user_id, !member!.profile!.is_active),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['members', orgId] });
      setAccountMessage(member?.profile?.is_active ? 'Account deactivated.' : 'Account reactivated.');
    },
    onError: (e) => setAccountMessage(errorMessage(e)),
  });

  if (!member) return null;
  const name = member.profile?.full_name || member.profile?.email || 'Member';
  return (
    <Modal open onClose={onClose} title={`Edit ${name}`}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setError(null); save.mutate(); }}>
        <Select label="Role" value={role} onChange={(e) => setRole(e.target.value as AppRole)}>
          {roles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </Select>
        <Select label="Access" value={status} onChange={(e) => setStatus(e.target.value as 'active' | 'suspended')} hint="Suspended people keep their account but cannot open this workspace.">
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </Select>
        {needsPermissions(role) ? <PermissionsEditor value={perms} onChange={setPerms} /> : null}
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.isPending}>Save changes</Button>
        </div>
      </form>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
        {member.profile?.email ? (
          <Button type="button" variant="secondary" loading={resetPassword.isPending} onClick={() => { setAccountMessage(null); resetPassword.mutate(); }}>
            Send password reset link
          </Button>
        ) : null}
        {canDeactivateAccount && member.profile ? (
          <Button
            type="button"
            variant={member.profile.is_active ? 'danger' : 'secondary'}
            loading={changeAccountStatus.isPending}
            onClick={() => { setAccountMessage(null); changeAccountStatus.mutate(); }}
          >
            {member.profile.is_active ? 'Deactivate account' : 'Reactivate account'}
          </Button>
        ) : null}
      </div>
      {accountMessage ? <p role="status" className="mt-3 text-sm text-muted">{accountMessage}</p> : null}
    </Modal>
  );
}

function RemoveMemberModal({ member, orgId, onClose }: { member: Member | null; orgId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: () => removeMembership(member!.membership.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['members', orgId] });
      onClose();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  if (!member) return null;
  const name = member.profile?.full_name || member.profile?.email || 'this person';
  return (
    <Modal open onClose={onClose} title="Remove access?" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="danger" loading={remove.isPending} onClick={() => { setError(null); remove.mutate(); }}>Remove</Button></>}>
      <p className="text-sm text-ink">{name} will immediately lose access to this workspace. Their account is not deleted, and you can invite them again later.</p>
      {error ? <p role="alert" className="mt-3 text-sm text-danger">{error}</p> : null}
    </Modal>
  );
}

export function MembersPanel({ orgId, kind, actorRole, actorUserId, title, canInviteClientMembers = false }: MembersPanelProps) {
  const queryClient = useQueryClient();
  const members = useMembers(orgId);
  const invitations = useInvitations(orgId);
  const roles = roleOptionsFor(kind, actorRole, canInviteClientMembers);
  const canInvite = roles.length > 0;
  const canManageMembers = kind === 'agency'
    ? actorRole === 'agency_owner'
    : actorRole === 'agency_owner' || actorRole === 'agency_admin' || actorRole === 'client_owner';

  const [inviteOpen, setInviteOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [resent, setResent] = useState<InviteResult | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const revoke = useMutation({
    mutationFn: (id: string) => revokeInvitation(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['invitations', orgId] }),
    onError: (e) => setActionError(errorMessage(e)),
  });
  const resend = useMutation({
    mutationFn: async (inv: InvitationItem) => {
      await revokeInvitation(inv.id);
      return inviteMember({ orgId, email: inv.email, role: inv.role, permissions: inv.module_permissions });
    },
    onSuccess: (r) => {
      setResent(r);
      void queryClient.invalidateQueries({ queryKey: ['invitations', orgId] });
    },
    onError: (e) => setActionError(errorMessage(e)),
  });

  const canEdit = (m: Member) =>
    canManageMembers && m.membership.user_id !== actorUserId && m.membership.role !== 'agency_owner' &&
    (kind === 'agency' || actorRole !== 'client_owner' || m.membership.role === 'client_member');

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 md:px-5">
          <h2 className="text-base font-semibold text-navy">{title ?? 'People'}</h2>
          {canInvite ? <Button icon="person_add" onClick={() => setInviteOpen(true)}>Invite</Button> : null}
        </div>

        {members.isPending ? (
          <div className="space-y-3 p-4"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
        ) : members.isError ? (
          <ErrorState message={errorMessage(members.error)} onRetry={() => void members.refetch()} />
        ) : members.data.length === 0 ? (
          <EmptyState icon="group" title="No one here yet" description={canInvite ? 'Invite the first person to give them access.' : undefined} />
        ) : (
          <ul className="divide-y divide-line">
            {members.data.map((m) => {
              const name = m.profile?.full_name || m.profile?.email || 'Unknown user';
              return (
                <li key={m.membership.id} className="flex flex-wrap items-center gap-3 px-4 py-3 md:px-5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cobalt-subtle text-sm font-semibold text-cobalt" aria-hidden="true">{initials(name)}</span>
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="truncate text-sm font-semibold text-ink">{name}{m.membership.user_id === actorUserId ? ' (you)' : ''}</p>
                    <p className="truncate text-xs text-muted">{m.profile?.email}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill tone="info">{ROLE_LABELS[m.membership.role]}</StatusPill>
                    {m.membership.status === 'suspended' ? <StatusPill tone="warning">Suspended</StatusPill> : null}
                    {m.profile && !m.profile.is_active ? <StatusPill tone="danger">Account deactivated</StatusPill> : null}
                  </div>
                  {canEdit(m) ? (
                    <div className="flex gap-1">
                      <Button variant="ghost" className="!px-2.5" aria-label={`Edit ${name}`} onClick={() => setEditing(m)}><Icon name="edit" /></Button>
                      <Button variant="ghost" className="!px-2.5 hover:!text-danger" aria-label={`Remove ${name}`} onClick={() => setRemoving(m)}><Icon name="person_remove" /></Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {canInvite ? (
        <Card>
          <div className="border-b border-line px-4 py-3 md:px-5"><h2 className="text-base font-semibold text-navy">Invitations</h2></div>
          {invitations.isPending ? (
            <div className="space-y-3 p-4"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
          ) : invitations.isError ? (
            <ErrorState message={errorMessage(invitations.error)} onRetry={() => void invitations.refetch()} />
          ) : invitations.data.length === 0 ? (
            <p className="px-4 py-5 text-sm text-muted md:px-5">No invitations yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {invitations.data.map((inv) => {
                const expired = inv.status === 'pending' && new Date(inv.expires_at).getTime() <= Date.now();
                const label = expired ? 'Expired' : inv.status.charAt(0).toUpperCase() + inv.status.slice(1);
                const dateLabel = inv.status === 'pending'
                  ? `expires ${new Date(inv.expires_at).toLocaleDateString()}`
                  : `created ${new Date(inv.created_at).toLocaleDateString()}`;
                return (
                  <li key={inv.id} className="flex flex-wrap items-center gap-3 px-4 py-3 md:px-5">
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="truncate text-sm font-semibold text-ink">{inv.email}</p>
                      <p className="text-xs text-muted">{ROLE_LABELS[inv.role]} · {dateLabel}</p>
                    </div>
                    <StatusPill tone={inv.status === 'accepted' ? 'success' : inv.status === 'pending' || inv.status === 'expired' ? 'warning' : 'neutral'}>
                      {label}
                    </StatusPill>
                    <div className="flex gap-2">
                      {inv.status === 'pending' ? (
                        <>
                          <Button variant="secondary" loading={resend.isPending && resend.variables?.id === inv.id} onClick={() => { setActionError(null); resend.mutate(inv); }}>New link</Button>
                          <Button variant="ghost" loading={revoke.isPending && revoke.variables === inv.id} onClick={() => { setActionError(null); revoke.mutate(inv.id); }}>Revoke</Button>
                        </>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      ) : null}

      {actionError ? <p role="alert" className="text-sm text-danger">{actionError}</p> : null}

      {canInvite ? <InviteModal open={inviteOpen} onClose={() => setInviteOpen(false)} orgId={orgId} roles={roles} /> : null}
      <EditMemberModal
        key={editing?.membership.id ?? 'none'}
        member={editing}
        roles={roles}
        orgId={orgId}
        onClose={() => setEditing(null)}
        canDeactivateAccount={actorRole === 'agency_owner'}
      />
      <RemoveMemberModal member={removing} orgId={orgId} onClose={() => setRemoving(null)} />
      <Modal open={resent !== null} onClose={() => setResent(null)} title="New invitation created">
        {resent ? <InviteResultView result={resent} onDone={() => setResent(null)} /> : null}
      </Modal>
    </div>
  );
}
