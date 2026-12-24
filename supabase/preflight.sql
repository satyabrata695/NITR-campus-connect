-- Read-only inspection. Run against the CONFIRMED target before considering db push.
begin read only;
select current_database(), current_user, current_setting('server_version') as postgres_version;
select n.nspname as schema, c.relname as relation, c.relkind, c.relrowsecurity
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','campus_private','supabase_migrations')
order by 1,2;
select n.nspname, t.typname from pg_type t join pg_namespace n on n.oid=t.typnamespace
where n.nspname in ('public','campus_private') and t.typtype in ('e','d') order by 1,2;
select extname, extversion, extnamespace::regnamespace from pg_extension where extname='btree_gist';
select rolname, rolbypassrls from pg_roles where rolname in ('anon','authenticated','service_role');
select table_schema,table_name,grantee,privilege_type from information_schema.role_table_grants
where table_schema='public' order by table_name,grantee,privilege_type;
select schemaname,tablename,policyname,roles,cmd from pg_policies where schemaname='public';
-- If schema_migrations exists, separately inspect:
-- select version, name from supabase_migrations.schema_migrations order by version;
rollback;
