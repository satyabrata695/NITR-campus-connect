-- Step 8: run only after Step 7. Never reapply the Step 7 migration.
begin;

-- FORCE RLS is retained. A narrow private function owned by the trusted
-- postgres administrator is necessary to provision profiles from Auth.
do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'postgres' and (rolsuper or rolbypassrls)) then
    raise exception 'Provisioning requires the trusted postgres owner to bypass FORCE RLS';
  end if;
end $$;

create function campus_private.provision_auth_profile()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare safe_name text;
begin
  if jsonb_typeof(new.raw_user_meta_data -> 'full_name') = 'string' then
    safe_name := nullif(left(btrim(new.raw_user_meta_data ->> 'full_name'), 120), '');
  end if;
  insert into public.profiles (id, full_name, role, account_status)
    values (new.id, safe_name, 'student'::public.profile_role, 'active'::public.account_status);
  return new;
end;
$$;
alter function campus_private.provision_auth_profile() owner to postgres;
revoke all on function campus_private.provision_auth_profile() from public, anon, authenticated, service_role;

create trigger campus_profile_after_signup
after insert on auth.users
for each row execute function campus_private.provision_auth_profile();

-- Existing profile data is never overwritten. Ignore all privilege metadata.
insert into public.profiles (id, full_name, role, account_status)
select u.id,
  case when jsonb_typeof(u.raw_user_meta_data -> 'full_name') = 'string'
    then nullif(left(btrim(u.raw_user_meta_data ->> 'full_name'),120),'') else null end,
  'student'::public.profile_role, 'active'::public.account_status
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id)
on conflict (id) do nothing;

commit;
