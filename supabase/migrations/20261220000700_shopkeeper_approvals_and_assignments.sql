-- Step 16: Transactional shopkeeper verification, approval, assignment, revocation,
-- and private administrative accountability records.
-- Preserves all 8 prior migrations, RLS policies, and column-level grants.

begin;

-- 1. Private append-only administrative accountability history.
create table public.shopkeeper_admin_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (
    event_type in (
      'request_approved',
      'request_rejected',
      'invitation_assigned',
      'assignment_created',
      'assignment_revoked'
    )
  ),
  actor_id uuid not null references public.profiles(id) on delete restrict,
  target_user_id uuid not null references public.profiles(id) on delete cascade,
  shop_id uuid references public.shops(id) on delete set null,
  request_id uuid references public.shopkeeper_access_requests(id) on delete set null,
  invitation_id uuid references public.shopkeeper_invitations(id) on delete set null,
  assignment_id uuid references public.shopkeeper_assignments(id) on delete set null,
  assignment_role public.assignment_role,
  verification_note text check (
    verification_note is null or length(btrim(verification_note)) <= 500
  ),
  created_at timestamptz not null default now()
);

create index shopkeeper_admin_events_target_idx
  on public.shopkeeper_admin_events (target_user_id, created_at desc);
create index shopkeeper_admin_events_request_idx
  on public.shopkeeper_admin_events (request_id, created_at desc)
  where request_id is not null;
create index shopkeeper_admin_events_created_idx
  on public.shopkeeper_admin_events (created_at desc);

alter table public.shopkeeper_admin_events enable row level security;
alter table public.shopkeeper_admin_events force row level security;

revoke all on public.shopkeeper_admin_events from public, anon, authenticated;
grant select on public.shopkeeper_admin_events to authenticated;

create policy shopkeeper_admin_events_read
  on public.shopkeeper_admin_events
  for select
  to authenticated
  using (campus_private.is_admin());

-- 2. Narrow admin-only auth summary lookup (email + confirmation timestamp only).
create function public.admin_get_user_auth_summary(target_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  u record;
begin
  if not campus_private.is_admin() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select email, email_confirmed_at
  into u
  from auth.users
  where id = target_user;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'email', u.email,
    'email_confirmed_at', u.email_confirmed_at
  );
end;
$$;

alter function public.admin_get_user_auth_summary(uuid) owner to postgres;
revoke all on function public.admin_get_user_auth_summary(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_get_user_auth_summary(uuid) to authenticated;

-- 3. Transactional shopkeeper application approval (existing shop OR proposed new shop).
create function public.admin_approve_shopkeeper_request(
  target_request uuid,
  assign_shop_id uuid default null,
  create_draft_name text default null,
  create_draft_slug text default null,
  create_draft_type public.shop_type default null,
  create_draft_catalog_mode public.catalog_mode default 'menu',
  assigned_role public.assignment_role default 'manager',
  verification_confirmed boolean default false,
  verification_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  req public.shopkeeper_access_requests%rowtype;
  applicant public.profiles%rowtype;
  resolved_shop_id uuid;
  created_draft boolean := false;
  resulting_assignment_id uuid;
  clean_note text := nullif(btrim(coalesce(verification_note, '')), '');
  clean_draft_name text := nullif(btrim(coalesce(create_draft_name, '')), '');
  clean_draft_slug text := nullif(lower(btrim(coalesce(create_draft_slug, ''))), '');
begin
  if not campus_private.is_admin() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if verification_confirmed is not true then
    raise exception 'Manual ownership verification confirmation is required' using errcode = '22023';
  end if;

  if clean_note is not null and length(clean_note) > 500 then
    raise exception 'Verification note exceeds 500 characters' using errcode = '22023';
  end if;

  -- Lock request row to serialize concurrent administrative decisions.
  select * into req
  from public.shopkeeper_access_requests
  where id = target_request
  for update;

  if not found then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;

  if req.request_status <> 'pending' then
    raise exception 'Request is no longer pending' using errcode = '42501';
  end if;

  if req.requester_id = auth.uid() then
    raise exception 'Administrators cannot approve their own request' using errcode = '42501';
  end if;

  -- Lock applicant profile row.
  select * into applicant
  from public.profiles
  where id = req.requester_id
  for update;

  if not found or applicant.account_status <> 'active' or applicant.role = 'admin' then
    raise exception 'Applicant account is not eligible for shopkeeper assignment' using errcode = '42501';
  end if;

  if req.shop_id is not null then
    -- Existing-shop request: shop must match the requested non-archived shop.
    if assign_shop_id is not null and assign_shop_id <> req.shop_id then
      raise exception 'Requested shop does not match supplied shop identifier' using errcode = '22023';
    end if;

    if not exists (
      select 1 from public.shops s
      where s.id = req.shop_id and s.publication_status <> 'archived'
    ) then
      raise exception 'Existing non-archived shop is required' using errcode = '22023';
    end if;

    resolved_shop_id := req.shop_id;
  else
    -- Proposed new-shop request: either link an existing non-archived shop OR create a minimal draft shop.
    if assign_shop_id is not null then
      if not exists (
        select 1 from public.shops s
        where s.id = assign_shop_id and s.publication_status <> 'archived'
      ) then
        raise exception 'Selected shop is unavailable or archived' using errcode = '22023';
      end if;
      resolved_shop_id := assign_shop_id;
    else
      if clean_draft_name is null or clean_draft_slug is null or create_draft_type is null then
        raise exception 'Select an existing shop or supply draft shop name, slug, and type' using errcode = '22023';
      end if;

      insert into public.shops (
        name,
        slug,
        shop_type,
        catalog_mode,
        publication_status,
        verification_status,
        is_featured
      )
      values (
        clean_draft_name,
        clean_draft_slug,
        create_draft_type,
        coalesce(create_draft_catalog_mode, 'menu'),
        'draft',
        'unverified',
        false
      )
      returning id into resolved_shop_id;

      created_draft := true;
    end if;
  end if;

  update public.shopkeeper_access_requests
  set
    request_status = 'approved',
    reviewed_by = auth.uid(),
    reviewed_at = now(),
    rejection_reason = null
  where id = target_request;

  update public.profiles
  set role = 'shopkeeper'
  where id = req.requester_id
    and role in ('student', 'contributor');

  insert into public.shopkeeper_assignments (
    user_id,
    shop_id,
    assignment_role,
    assignment_status,
    assigned_by
  )
  values (
    req.requester_id,
    resolved_shop_id,
    assigned_role,
    'active',
    auth.uid()
  )
  on conflict (user_id, shop_id) do update set
    assignment_role = excluded.assignment_role,
    assignment_status = 'active',
    assigned_by = auth.uid()
  returning id into resulting_assignment_id;

  insert into public.shopkeeper_admin_events (
    event_type,
    actor_id,
    target_user_id,
    shop_id,
    request_id,
    assignment_id,
    assignment_role,
    verification_note
  )
  values (
    'request_approved',
    auth.uid(),
    req.requester_id,
    resolved_shop_id,
    target_request,
    resulting_assignment_id,
    assigned_role,
    clean_note
  );

  return jsonb_build_object(
    'approved', true,
    'shop_id', resolved_shop_id,
    'assignment_id', resulting_assignment_id,
    'created_draft_shop', created_draft
  );
end;
$$;

alter function public.admin_approve_shopkeeper_request(
  uuid, uuid, text, text, public.shop_type, public.catalog_mode, public.assignment_role, boolean, text
) owner to postgres;
revoke all on function public.admin_approve_shopkeeper_request(
  uuid, uuid, text, text, public.shop_type, public.catalog_mode, public.assignment_role, boolean, text
) from public, anon, authenticated, service_role;
grant execute on function public.admin_approve_shopkeeper_request(
  uuid, uuid, text, text, public.shop_type, public.catalog_mode, public.assignment_role, boolean, text
) to authenticated;

-- 4. Transactional shopkeeper application rejection with accountability log.
create function public.admin_reject_shopkeeper_request(
  target_request uuid,
  reason text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  req public.shopkeeper_access_requests%rowtype;
  clean_reason text := nullif(btrim(coalesce(reason, '')), '');
begin
  if not campus_private.is_admin() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if clean_reason is null or length(clean_reason) > 500 then
    raise exception 'A rejection reason between 1 and 500 characters is required' using errcode = '22023';
  end if;

  select * into req
  from public.shopkeeper_access_requests
  where id = target_request
  for update;

  if not found then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;

  if req.request_status <> 'pending' then
    raise exception 'Request is no longer pending' using errcode = '42501';
  end if;

  if req.requester_id = auth.uid() then
    raise exception 'Administrators cannot review their own request' using errcode = '42501';
  end if;

  update public.shopkeeper_access_requests
  set
    request_status = 'rejected',
    reviewed_by = auth.uid(),
    reviewed_at = now(),
    rejection_reason = clean_reason
  where id = target_request;

  insert into public.shopkeeper_admin_events (
    event_type,
    actor_id,
    target_user_id,
    shop_id,
    request_id,
    verification_note
  )
  values (
    'request_rejected',
    auth.uid(),
    req.requester_id,
    req.shop_id,
    target_request,
    clean_reason
  );

  return true;
end;
$$;

alter function public.admin_reject_shopkeeper_request(uuid, text) owner to postgres;
revoke all on function public.admin_reject_shopkeeper_request(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_reject_shopkeeper_request(uuid, text) to authenticated;

-- 5. Transactional shopkeeper assignment (activated invited user or existing eligible shopkeeper).
create function public.admin_assign_shopkeeper(
  target_user uuid,
  target_shop uuid,
  assigned_role public.assignment_role default 'manager',
  source_invitation uuid default null,
  verification_confirmed boolean default false,
  verification_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  target_profile public.profiles%rowtype;
  inv public.shopkeeper_invitations%rowtype;
  existing_assignment public.shopkeeper_assignments%rowtype;
  resulting_assignment_id uuid;
  clean_note text := nullif(btrim(coalesce(verification_note, '')), '');
begin
  if not campus_private.is_admin() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if verification_confirmed is not true then
    raise exception 'Manual ownership verification confirmation is required' using errcode = '22023';
  end if;

  if clean_note is not null and length(clean_note) > 500 then
    raise exception 'Verification note exceeds 500 characters' using errcode = '22023';
  end if;

  if target_user = auth.uid() then
    raise exception 'Administrators cannot assign shops to themselves' using errcode = '42501';
  end if;

  select * into target_profile
  from public.profiles
  where id = target_user
  for update;

  if not found or target_profile.account_status <> 'active' or target_profile.role = 'admin' then
    raise exception 'Target account is not eligible for shopkeeper assignment' using errcode = '42501';
  end if;

  if source_invitation is not null then
    select * into inv
    from public.shopkeeper_invitations
    where id = source_invitation
    for update;

    if not found or inv.status <> 'activated' or inv.auth_user_id <> target_user then
      raise exception 'Invitation must be activated and belong to the target user' using errcode = '42501';
    end if;
  end if;

  if not exists (
    select 1 from public.shops s
    where s.id = target_shop and s.publication_status <> 'archived'
  ) then
    raise exception 'Target shop does not exist or is archived' using errcode = '22023';
  end if;

  select * into existing_assignment
  from public.shopkeeper_assignments
  where user_id = target_user and shop_id = target_shop
  for update;

  if found and existing_assignment.assignment_status = 'active' then
    raise exception 'An active assignment already exists for this user and shop' using errcode = '23505';
  end if;

  update public.profiles
  set role = 'shopkeeper'
  where id = target_user
    and role in ('student', 'contributor');

  insert into public.shopkeeper_assignments (
    user_id,
    shop_id,
    assignment_role,
    assignment_status,
    assigned_by
  )
  values (
    target_user,
    target_shop,
    assigned_role,
    'active',
    auth.uid()
  )
  on conflict (user_id, shop_id) do update set
    assignment_role = excluded.assignment_role,
    assignment_status = 'active',
    assigned_by = auth.uid()
  returning id into resulting_assignment_id;

  insert into public.shopkeeper_admin_events (
    event_type,
    actor_id,
    target_user_id,
    shop_id,
    invitation_id,
    assignment_id,
    assignment_role,
    verification_note
  )
  values (
    case when source_invitation is not null then 'invitation_assigned' else 'assignment_created' end,
    auth.uid(),
    target_user,
    target_shop,
    source_invitation,
    resulting_assignment_id,
    assigned_role,
    clean_note
  );

  return jsonb_build_object(
    'assigned', true,
    'assignment_id', resulting_assignment_id
  );
end;
$$;

alter function public.admin_assign_shopkeeper(
  uuid, uuid, public.assignment_role, uuid, boolean, text
) owner to postgres;
revoke all on function public.admin_assign_shopkeeper(
  uuid, uuid, public.assignment_role, uuid, boolean, text
) from public, anon, authenticated, service_role;
grant execute on function public.admin_assign_shopkeeper(
  uuid, uuid, public.assignment_role, uuid, boolean, text
) to authenticated;

-- 6. Transactional assignment revocation preserving historical records and unrelated assignments.
create function public.admin_revoke_shopkeeper_assignment(
  target_assignment uuid,
  revocation_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  asgn public.shopkeeper_assignments%rowtype;
  remaining_active integer;
  clean_note text := nullif(btrim(coalesce(revocation_note, '')), '');
begin
  if not campus_private.is_admin() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if clean_note is not null and length(clean_note) > 500 then
    raise exception 'Revocation note exceeds 500 characters' using errcode = '22023';
  end if;

  select * into asgn
  from public.shopkeeper_assignments
  where id = target_assignment
  for update;

  if not found then
    raise exception 'Assignment not found' using errcode = 'P0002';
  end if;

  if asgn.assignment_status <> 'active' then
    raise exception 'Assignment is not currently active' using errcode = '42501';
  end if;

  update public.shopkeeper_assignments
  set
    assignment_status = 'revoked',
    assigned_by = auth.uid()
  where id = target_assignment;

  select count(*)::integer into remaining_active
  from public.shopkeeper_assignments a
  join public.shops s on s.id = a.shop_id
  where a.user_id = asgn.user_id
    and a.assignment_status = 'active'
    and s.publication_status <> 'archived';

  insert into public.shopkeeper_admin_events (
    event_type,
    actor_id,
    target_user_id,
    shop_id,
    assignment_id,
    assignment_role,
    verification_note
  )
  values (
    'assignment_revoked',
    auth.uid(),
    asgn.user_id,
    asgn.shop_id,
    target_assignment,
    asgn.assignment_role,
    clean_note
  );

  return jsonb_build_object(
    'revoked', true,
    'remaining_active_assignments', remaining_active
  );
end;
$$;

alter function public.admin_revoke_shopkeeper_assignment(uuid, text) owner to postgres;
revoke all on function public.admin_revoke_shopkeeper_assignment(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_revoke_shopkeeper_assignment(uuid, text) to authenticated;

-- 7. Close legacy bypass paths so all approvals, rejections, assignments, and
-- revocations MUST go through the Step 16 transactional RPCs with mandatory
-- ownership verification, non-self checks, and append-only accountability logging.
revoke execute on function public.admin_review_shopkeeper_request(uuid, public.request_status, text)
  from public, anon, authenticated, service_role;

revoke insert, update, delete on public.shopkeeper_assignments
  from public, anon, authenticated;
drop policy if exists shopkeeper_assignments_insert on public.shopkeeper_assignments;
drop policy if exists shopkeeper_assignments_update on public.shopkeeper_assignments;

commit;
