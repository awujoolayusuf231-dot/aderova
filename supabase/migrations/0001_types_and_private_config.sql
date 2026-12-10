-- ADEROVA PULSE 0001: private schema, enums, internal config, shared trigger helper
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create type public.org_type as enum ('agency', 'client');
create type public.org_status as enum ('active', 'suspended', 'archived');
create type public.app_role as enum ('agency_owner', 'agency_admin', 'agency_staff', 'client_owner', 'client_member');
create type public.membership_status as enum ('active', 'suspended');
create type public.invitation_status as enum ('pending', 'accepted', 'revoked', 'expired');

-- Server-side configuration. Not reachable by anon or authenticated roles.
create table private.app_config (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
revoke all on private.app_config from public, anon, authenticated;
insert into private.app_config (key, value) values ('owner_email', 'aderovapulse@gmail.com');

create function private.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
