-- Read-only Step 8 preflight. No application rows or secrets returned.
select jsonb_build_object(
 'profiles_exists', to_regclass('public.profiles') is not null,
 'rls_enabled', (select relrowsecurity from pg_class where oid=to_regclass('public.profiles')),
 'rls_forced', (select relforcerowsecurity from pg_class where oid=to_regclass('public.profiles')),
 'postgres_can_provision', (select rolsuper or rolbypassrls from pg_roles where rolname='postgres'),
 'existing_auth_triggers', (select coalesce(jsonb_agg(pg_get_triggerdef(oid)), '[]'::jsonb) from pg_trigger where tgrelid=to_regclass('auth.users') and not tgisinternal),
 'profile_columns', (select jsonb_agg(jsonb_build_object('name',column_name,'type',udt_name,'nullable',is_nullable,'default',column_default) order by ordinal_position) from information_schema.columns where table_schema='public' and table_name='profiles')
) as report;
