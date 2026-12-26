-- Step 15: Private administrator-initiated shopkeeper invitation tracking.
-- Preserves all prior migrations, RLS policies, and profile role semantics.

begin;

create type public.invitation_status as enum (
  'requested',
  'sent',
  'failed',
  'activated',
  'existing_account',
  'expired',
  'revoked'
);

create table public.shopkeeper_invitations (
  id uuid primary key default gen_random_uuid(),
  recipient_email text not null
    check (
      length(btrim(recipient_email)) > 3
      and length(recipient_email) <= 254
      and recipient_email = lower(btrim(recipient_email))
    ),
  recipient_name text not null
    check (length(btrim(recipient_name)) > 0 and length(recipient_name) <= 120),
  invited_by uuid not null references public.profiles(id) on delete restrict,
  auth_user_id uuid references public.profiles(id) on delete set null,
  status public.invitation_status not null default 'requested',
  consent_confirmed boolean not null default false check (consent_confirmed = true),
  onboarding_note text check (onboarding_note is null or length(onboarding_note) <= 500),
  failure_code text check (failure_code is null or length(failure_code) <= 80),
  sent_at timestamptz,
  expires_at timestamptz,
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (sent_at is null or sent_at >= created_at),
  check (activated_at is null or activated_at >= created_at),
  check (expires_at is null or sent_at is null or expires_at >= sent_at)
);

-- Prevent duplicate or simultaneous active invitations for the same recipient email.
create unique index shopkeeper_invitations_active_email_idx
  on public.shopkeeper_invitations (lower(btrim(recipient_email)))
  where status in ('requested', 'sent');

create index shopkeeper_invitations_invited_by_idx
  on public.shopkeeper_invitations (invited_by);

create index shopkeeper_invitations_auth_user_idx
  on public.shopkeeper_invitations (auth_user_id)
  where auth_user_id is not null;

create index shopkeeper_invitations_status_created_idx
  on public.shopkeeper_invitations (status, created_at desc);

create trigger shopkeeper_invitations_set_updated_at
  before update on public.shopkeeper_invitations
  for each row execute function campus_private.touch_updated_at();

alter table public.shopkeeper_invitations enable row level security;
alter table public.shopkeeper_invitations force row level security;

revoke all on public.shopkeeper_invitations from public, anon, authenticated;
grant select on public.shopkeeper_invitations to authenticated;
grant insert (recipient_email, recipient_name, invited_by, consent_confirmed, onboarding_note)
  on public.shopkeeper_invitations to authenticated;
grant update (status, auth_user_id, failure_code, sent_at, expires_at, activated_at)
  on public.shopkeeper_invitations to authenticated;

create policy shopkeeper_invitations_read
  on public.shopkeeper_invitations
  for select
  to authenticated
  using (campus_private.is_admin());

create policy shopkeeper_invitations_insert
  on public.shopkeeper_invitations
  for insert
  to authenticated
  with check (
    campus_private.is_admin()
    and invited_by = auth.uid()
    and status = 'requested'
    and consent_confirmed = true
    and auth_user_id is null
    and sent_at is null
    and activated_at is null
  );

create policy shopkeeper_invitations_update
  on public.shopkeeper_invitations
  for update
  to authenticated
  using (campus_private.is_admin())
  with check (campus_private.is_admin());

-- Narrow helper allowing an authenticated recipient to check whether their own
-- account has a live, non-expired 'sent' invitation matching their verified JWT email.
create function public.has_active_shopkeeper_invitation()
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  uid uuid := auth.uid();
  jwt_email text := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
begin
  if uid is null or length(jwt_email) = 0 or campus_private.active_role() is null then
    return false;
  end if;

  return exists (
    select 1
    from public.shopkeeper_invitations
    where auth_user_id = uid
      and recipient_email = jwt_email
      and status = 'sent'
      and (expires_at is null or expires_at > now())
  );
end;
$$;

alter function public.has_active_shopkeeper_invitation() owner to postgres;
revoke all on function public.has_active_shopkeeper_invitation() from public, anon, authenticated, service_role;
grant execute on function public.has_active_shopkeeper_invitation() to authenticated;

-- Narrow helper allowing an invited user who has completed activation to mark
-- only their own live 'sent' invitation as 'activated', without exposing table access.
create function public.mark_own_shopkeeper_invitation_activated()
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  uid uuid := auth.uid();
  jwt_email text := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
begin
  if uid is null or length(jwt_email) = 0 or campus_private.active_role() is null then
    return false;
  end if;

  update public.shopkeeper_invitations
  set
    status = 'activated',
    activated_at = coalesce(activated_at, now())
  where auth_user_id = uid
    and recipient_email = jwt_email
    and status = 'sent'
    and (expires_at is null or expires_at > now());

  return found;
end;
$$;

alter function public.mark_own_shopkeeper_invitation_activated() owner to postgres;
revoke all on function public.mark_own_shopkeeper_invitation_activated() from public, anon, authenticated, service_role;
grant execute on function public.mark_own_shopkeeper_invitation_activated() to authenticated;

commit;
