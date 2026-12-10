-- ADEROVA PULSE 0002: identity, organizations, memberships, assignments, invitations, audit log
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  type public.org_type not null,
  name text not null check (char_length(btrim(name)) between 2 and 160),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 63),
  status public.org_status not null default 'active',
  base_currency char(3) not null default 'USD' check (base_currency ~ '^[A-Z]{3}$'),
  country_code char(2) check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  timezone text not null default 'UTC',
  industry text,
  website_url text,
  logo_path text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Exactly one agency organization (Aderova Digital) may exist.
create unique index organizations_single_agency on public.organizations ((true)) where type = 'agency';
create index organizations_type_status_idx on public.organizations (type, status);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  avatar_path text,
  phone text,
  job_title text,
  locale text not null default 'en',
  timezone text not null default 'UTC',
  is_active boolean not null default true,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index profiles_email_lower_idx on public.profiles (lower(email));

create table public.organization_memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.app_role not null,
  status public.membership_status not null default 'active',
  -- Module access for agency_staff and client_member, e.g. {"campaigns": true, "leads": true}
  module_permissions jsonb not null default '{}'::jsonb check (jsonb_typeof(module_permissions) = 'object'),
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);
create index organization_memberships_user_idx on public.organization_memberships (user_id);
create index organization_memberships_org_role_idx on public.organization_memberships (organization_id, role);

create table public.agency_client_assignments (
  id uuid primary key default gen_random_uuid(),
  client_org_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  assigned_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (client_org_id, user_id)
);
create index agency_client_assignments_user_idx on public.agency_client_assignments (user_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null check (position('@' in email) > 1),
  role public.app_role not null,
  module_permissions jsonb not null default '{}'::jsonb check (jsonb_typeof(module_permissions) = 'object'),
  token_hash text not null unique,
  status public.invitation_status not null default 'pending',
  invited_by uuid references public.profiles (id) on delete set null,
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_by uuid references public.profiles (id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index invitations_org_status_idx on public.invitations (organization_id, status);
create index invitations_email_idx on public.invitations (lower(email));

-- Audit history is deliberately independent of tenant lifecycle: organization_id has no foreign key.
create table public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid references public.profiles (id) on delete set null,
  organization_id uuid,
  action text not null,
  entity_type text not null,
  entity_id text,
  changes jsonb,
  metadata jsonb not null default '{}'::jsonb
);
create index audit_logs_org_time_idx on public.audit_logs (organization_id, occurred_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);

create trigger set_updated_at before update on public.organizations for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.profiles for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.organization_memberships for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.invitations for each row execute function private.set_updated_at();
