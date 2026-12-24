-- Read-only aggregate verification. Does not return user identifiers or metadata.
select jsonb_build_object(
  'trigger_enabled', (select t.tgenabled = 'O' from pg_trigger t
    where t.tgrelid = 'auth.users'::regclass
      and t.tgname = 'campus_profile_after_signup' and not t.tgisinternal),
  'function_owner', (select pg_get_userbyid(p.proowner) from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'campus_private' and p.proname = 'provision_auth_profile'),
  'function_secure', (select p.prosecdef and p.proconfig @> array['search_path=pg_catalog']
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'campus_private' and p.proname = 'provision_auth_profile'),
  'missing_profiles', (select count(*) from auth.users u
    left join public.profiles p on p.id = u.id where p.id is null),
  'extra_profiles', (select count(*) from public.profiles p
    left join auth.users u on u.id = p.id where u.id is null),
  'anon_execute', has_function_privilege('anon', 'campus_private.provision_auth_profile()', 'EXECUTE'),
  'authenticated_execute', has_function_privilege('authenticated', 'campus_private.provision_auth_profile()', 'EXECUTE'),
  'service_execute', has_function_privilege('service_role', 'campus_private.provision_auth_profile()', 'EXECUTE')
) as report;
