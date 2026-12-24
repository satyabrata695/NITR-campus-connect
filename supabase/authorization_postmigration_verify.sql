-- Read-only Step 9 catalog verification; no user rows or credentials returned.
select jsonb_build_object(
  'function_exists', to_regprocedure('public.current_authorization()') is not null,
  'owner', pg_get_userbyid(p.proowner),
  'security_definer', p.prosecdef,
  'fixed_search_path', p.proconfig @> array['search_path=pg_catalog'],
  'anon_execute', has_function_privilege('anon', p.oid, 'EXECUTE'),
  'authenticated_execute', has_function_privilege('authenticated', p.oid, 'EXECUTE'),
  'service_role_execute', has_function_privilege('service_role', p.oid, 'EXECUTE'),
  'profiles_rls_forced', (select relrowsecurity and relforcerowsecurity from pg_class where oid='public.profiles'::regclass),
  'assignments_rls_forced', (select relrowsecurity and relforcerowsecurity from pg_class where oid='public.shopkeeper_assignments'::regclass),
  'anon_profile_select', has_table_privilege('anon','public.profiles','SELECT'),
  'authenticated_profile_select', has_table_privilege('authenticated','public.profiles','SELECT')
) as report
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname='current_authorization' and p.pronargs=0;
