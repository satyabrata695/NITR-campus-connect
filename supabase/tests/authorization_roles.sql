-- Isolated PostgreSQL only; fixtures and role changes are rolled back.
begin;
insert into auth.users(id,raw_user_meta_data)
values ('00000000-0000-4000-8000-000000000901','{"role":"admin"}');
insert into public.shops(id,name,slug,shop_type)
values ('00000000-0000-4000-8000-000000000902','Test Shop','step9-role-fixture','retail-store'),
       ('00000000-0000-4000-8000-000000000903','Other Shop','step9-other-fixture','retail-store');
update public.profiles set role='shopkeeper' where id='00000000-0000-4000-8000-000000000901';
insert into public.shopkeeper_assignments(user_id,shop_id,assignment_role,assignment_status)
values ('00000000-0000-4000-8000-000000000901','00000000-0000-4000-8000-000000000902','editor','pending');
select pg_catalog.set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000901',true);
set local role authenticated;
do $$ begin
  if (public.current_authorization()->>'role') <> 'shopkeeper' then raise exception 'role lookup failed'; end if;
  if jsonb_array_length(public.current_authorization()->'assignments') <> 0 then raise exception 'pending assignment authorized'; end if;
  begin update public.profiles set role='admin'; raise exception 'self-promotion succeeded';
  exception when insufficient_privilege then null; end;
  begin insert into public.shopkeeper_assignments(user_id,shop_id) values('00000000-0000-4000-8000-000000000901','00000000-0000-4000-8000-000000000903'); raise exception 'self-assignment succeeded';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.shopkeeper_assignments set assignment_status='active'
where user_id='00000000-0000-4000-8000-000000000901';
set local role authenticated;
do $$ begin
  if jsonb_array_length(public.current_authorization()->'assignments') <> 1 then raise exception 'active assignment missing'; end if;
  if public.current_authorization()->'assignments'->0->>'shop_id' <> '00000000-0000-4000-8000-000000000902' then raise exception 'wrong shop exposed'; end if;
end $$;
reset role;
update public.shopkeeper_assignments set assignment_status='revoked'
where user_id='00000000-0000-4000-8000-000000000901';
set local role authenticated;
do $$ begin
  if jsonb_array_length(public.current_authorization()->'assignments') <> 0 then raise exception 'revoked assignment authorized'; end if;
end $$;
reset role;
update public.profiles set role='admin'
where id='00000000-0000-4000-8000-000000000901';
set local role authenticated;
do $$ begin
  if public.current_authorization()->>'role' <> 'admin' or public.current_authorization()->>'account_status' <> 'active' then raise exception 'active admin lookup failed'; end if;
end $$;
reset role;
update public.profiles set role='admin', account_status='suspended'
where id='00000000-0000-4000-8000-000000000901';
set local role authenticated;
do $$ begin
  if public.current_authorization()->>'role' <> 'admin' or public.current_authorization()->>'account_status' <> 'suspended' then raise exception 'status or role lookup failed'; end if;
end $$;
reset role;
rollback;
