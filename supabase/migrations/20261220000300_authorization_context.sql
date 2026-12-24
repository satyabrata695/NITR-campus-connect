-- Step 9: narrow caller-derived authorization read. No table grants or RLS changes.
begin;
create function public.current_authorization()
returns jsonb
language sql stable security definer
set search_path = pg_catalog
as $$
  select case when auth.uid() is null then null else (
    select pg_catalog.jsonb_build_object(
      'user_id', p.id,
      'role', p.role,
      'account_status', p.account_status,
      'assignments', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'shop_id', a.shop_id,
          'assignment_role', a.assignment_role,
          'publication_status', s.publication_status
        ))
        from public.shopkeeper_assignments a
        join public.shops s on s.id = a.shop_id
        where a.user_id = p.id and a.assignment_status = 'active'
      ), '[]'::jsonb)
    ) from public.profiles p where p.id = auth.uid()
  ) end
$$;
alter function public.current_authorization() owner to postgres;
revoke all on function public.current_authorization() from public, anon, service_role;
grant execute on function public.current_authorization() to authenticated;
commit;
