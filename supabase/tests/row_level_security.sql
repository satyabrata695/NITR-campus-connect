-- Isolated test database only. All fixtures and writes roll back.
begin;
do $$
declare t text;
begin
  foreach t in array array['profiles','campus_zones','shop_categories','shops','shop_category_assignments','shopkeeper_assignments','shopkeeper_access_requests','catalog_categories','catalog_items','shop_business_hours','shop_hours_exceptions','shop_live_status','shop_announcements','shop_media'] loop
    if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=t and c.relrowsecurity and c.relforcerowsecurity) then raise exception 'RLS/FORCE missing: %',t; end if;
    if not exists(select 1 from pg_policies where schemaname='public' and tablename=t) then raise exception 'Policies missing: %',t; end if;
    if has_table_privilege('anon','public.'||t,'TRUNCATE') or has_table_privilege('authenticated','public.'||t,'TRUNCATE') then raise exception 'TRUNCATE grant: %',t; end if;
  end loop;
  if has_column_privilege('authenticated','public.profiles','role','UPDATE') or has_column_privilege('authenticated','public.profiles','account_status','UPDATE') or has_column_privilege('authenticated','public.shops','publication_status','UPDATE') or has_column_privilege('authenticated','public.shops','verification_status','UPDATE') or has_column_privilege('authenticated','public.shopkeeper_assignments','user_id','UPDATE') then raise exception 'Protected column writable'; end if;
end $$;
insert into auth.users(id) values
 ('00000000-0000-4000-8000-000000001001'), -- student
 ('00000000-0000-4000-8000-000000001002'), -- keeper A
 ('00000000-0000-4000-8000-000000001003'), -- keeper B
 ('00000000-0000-4000-8000-000000001004'); -- admin
update public.profiles set role='shopkeeper' where id in ('00000000-0000-4000-8000-000000001002','00000000-0000-4000-8000-000000001003');
update public.profiles set role='admin' where id='00000000-0000-4000-8000-000000001004';
insert into public.shops(id,name,slug,shop_type,publication_status,verification_status) values
 ('00000000-0000-4000-8000-000000001011','Public','step10-public','retail-store','published','verified'),
 ('00000000-0000-4000-8000-000000001012','Draft','step10-draft','retail-store','draft','unverified'),
 ('00000000-0000-4000-8000-000000001013','Archived','step10-archived','retail-store','archived','verified');
insert into public.shopkeeper_assignments(user_id,shop_id,assignment_status) values
 ('00000000-0000-4000-8000-000000001002','00000000-0000-4000-8000-000000001011','active'),
 ('00000000-0000-4000-8000-000000001003','00000000-0000-4000-8000-000000001012','active'),
 ('00000000-0000-4000-8000-000000001002','00000000-0000-4000-8000-000000001013','revoked');
insert into public.catalog_categories(id,shop_id,name) values
 ('00000000-0000-4000-8000-000000001021','00000000-0000-4000-8000-000000001011','Public category'),
 ('00000000-0000-4000-8000-000000001022','00000000-0000-4000-8000-000000001012','Private category');
insert into public.catalog_items(shop_id,catalog_category_id,name,item_type,price) values
 ('00000000-0000-4000-8000-000000001011','00000000-0000-4000-8000-000000001021','Public item','product',10),
 ('00000000-0000-4000-8000-000000001012','00000000-0000-4000-8000-000000001022','Private item','product',20);
insert into public.shop_categories(id,name,slug,is_active) values
 ('00000000-0000-4000-8000-000000001031','Public category','step10-public-category',true),
 ('00000000-0000-4000-8000-000000001032','Hidden category','step10-hidden-category',false);
insert into public.shop_category_assignments(shop_id,category_id) values
 ('00000000-0000-4000-8000-000000001011','00000000-0000-4000-8000-000000001031'),
 ('00000000-0000-4000-8000-000000001012','00000000-0000-4000-8000-000000001032');
insert into public.shop_business_hours(shop_id,day_of_week,is_closed,opens_at,closes_at)
values('00000000-0000-4000-8000-000000001011',1,false,'09:00','17:00');
insert into public.shop_announcements(shop_id,title,content,publication_status)
values ('00000000-0000-4000-8000-000000001011','Public notice','Visible','published'),
       ('00000000-0000-4000-8000-000000001012','Draft notice','Hidden','draft');
insert into public.shop_announcements(shop_id,title,content,publication_status,starts_at)
values('00000000-0000-4000-8000-000000001011','Future notice','Not yet', 'published',now()+interval '1 day');
insert into public.shop_media(shop_id,storage_bucket,storage_path,alt_text)
values('00000000-0000-4000-8000-000000001011','private-test','test-image.png','Test image');

set local role anon;
do $$ begin
  if (select count(*) from public.shops) <> 1 then raise exception 'anon shop visibility'; end if;
  if (select count(*) from public.catalog_items) <> 1 then raise exception 'anon item visibility'; end if;
  if (select count(*) from public.shop_business_hours) <> 1 then raise exception 'anon hours visibility'; end if;
  if (select count(*) from public.shop_announcements) <> 1 then raise exception 'anon announcement visibility'; end if;
  if (select count(*) from public.shop_category_assignments) <> 1 then raise exception 'anon category assignment visibility'; end if;
  if (select count(*) from public.shop_categories) <> 1 then raise exception 'anon global category visibility'; end if;
  begin perform * from public.shop_media; raise exception 'anon media path read'; exception when insufficient_privilege then null; end;
  begin perform * from public.profiles; raise exception 'anon profile read'; exception when insufficient_privilege then null; end;
  begin insert into public.shops(name,slug,shop_type) values('Bad','step10-bad','retail-store'); raise exception 'anon shop insert'; exception when insufficient_privilege then null; end;
end $$;
reset role;

select pg_catalog.set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000001001',true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.profiles) <> 1 then raise exception 'student profile isolation'; end if;
  if (select count(*) from public.shops) <> 1 then raise exception 'student shop isolation'; end if;
  update public.profiles set full_name='Own name' where id='00000000-0000-4000-8000-000000001001';
  if (select full_name from public.profiles where id='00000000-0000-4000-8000-000000001001') <> 'Own name' then raise exception 'own profile update'; end if;
  insert into public.shopkeeper_access_requests(requester_id,shop_id,message)
    values('00000000-0000-4000-8000-000000001001','00000000-0000-4000-8000-000000001011','Please review');
  if (select count(*) from public.shopkeeper_access_requests) <> 1 then raise exception 'own request insert'; end if;
  begin update public.profiles set role='admin'; raise exception 'student self-promotion'; exception when insufficient_privilege then null; end;
  begin update public.profiles set account_status='active'; raise exception 'student status write'; exception when insufficient_privilege then null; end;
  begin perform public.admin_set_shop_state('00000000-0000-4000-8000-000000001012','published','verified'); raise exception 'student published shop'; exception when insufficient_privilege then null; end;
  begin perform public.admin_set_account_status('00000000-0000-4000-8000-000000001002','disabled'); raise exception 'student changed status'; exception when insufficient_privilege then null; end;
  begin insert into public.shopkeeper_assignments(user_id,shop_id) values('00000000-0000-4000-8000-000000001001','00000000-0000-4000-8000-000000001011'); raise exception 'self-assignment'; exception when insufficient_privilege then null; end;
end $$;
reset role;

select pg_catalog.set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000001002',true);
set local role authenticated;
do $$ declare n integer; begin
  update public.shops set description='Allowed' where id='00000000-0000-4000-8000-000000001011';
  get diagnostics n=row_count; if n<>1 then raise exception 'keeper assigned update'; end if;
  update public.catalog_items set price=11 where shop_id='00000000-0000-4000-8000-000000001011';
  get diagnostics n=row_count; if n<>1 then raise exception 'keeper item update'; end if;
  update public.catalog_items set price=99 where shop_id='00000000-0000-4000-8000-000000001012';
  get diagnostics n=row_count; if n<>0 then raise exception 'cross-shop item update'; end if;
  begin update public.catalog_items set shop_id='00000000-0000-4000-8000-000000001012',catalog_category_id='00000000-0000-4000-8000-000000001022' where shop_id='00000000-0000-4000-8000-000000001011'; raise exception 'cross-shop item transfer'; exception when insufficient_privilege then null; end;
  insert into public.shop_live_status(shop_id,status) values('00000000-0000-4000-8000-000000001011','open');
  update public.shops set description='Forbidden' where id='00000000-0000-4000-8000-000000001012';
  get diagnostics n=row_count; if n<>0 then raise exception 'cross-shop update'; end if;
  begin update public.shops set publication_status='published' where id='00000000-0000-4000-8000-000000001011'; raise exception 'keeper publication change'; exception when insufficient_privilege then null; end;
  begin update public.profiles set role='admin'; raise exception 'keeper self-promotion'; exception when insufficient_privilege then null; end;
end $$;
reset role;

select pg_catalog.set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000001003',true);
set local role authenticated;
do $$ declare n integer; begin
  update public.shops set description='Keeper B' where id='00000000-0000-4000-8000-000000001012';
  get diagnostics n=row_count; if n<>1 then raise exception 'keeper B own draft shop'; end if;
  update public.shops set description='Forbidden B' where id='00000000-0000-4000-8000-000000001011';
  get diagnostics n=row_count; if n<>0 then raise exception 'keeper B cross-shop update'; end if;
end $$;
reset role;

insert into public.shopkeeper_assignments(user_id,shop_id,assignment_status)
values('00000000-0000-4000-8000-000000001002','00000000-0000-4000-8000-000000001012','active');
update public.shopkeeper_assignments set assignment_status='active'
where user_id='00000000-0000-4000-8000-000000001002' and shop_id='00000000-0000-4000-8000-000000001013';
select pg_catalog.set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000001002',true);
set local role authenticated;
do $$ declare n integer; begin
  update public.shops set description='Second assigned shop' where id='00000000-0000-4000-8000-000000001012';
  get diagnostics n=row_count; if n<>1 then raise exception 'multiple assignments denied'; end if;
  update public.shops set description='Archived should not write' where id='00000000-0000-4000-8000-000000001013';
  get diagnostics n=row_count; if n<>0 then raise exception 'archived assigned shop writable'; end if;
end $$;
reset role;
update public.shopkeeper_assignments set assignment_status='revoked'
where user_id='00000000-0000-4000-8000-000000001002' and shop_id='00000000-0000-4000-8000-000000001012';
set local role authenticated;
do $$ declare n integer; begin
  update public.shops set description='Revoked should not write' where id='00000000-0000-4000-8000-000000001012';
  get diagnostics n=row_count; if n<>0 then raise exception 'revoked assignment writable'; end if;
end $$;
reset role;

insert into public.shopkeeper_access_requests(requester_id,shop_id,message)
values('00000000-0000-4000-8000-000000001003','00000000-0000-4000-8000-000000001011','Reject fixture');
select pg_catalog.set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000001004',true);
set local role authenticated;
do $$ declare n integer; approval uuid; rejection uuid; announcement uuid; begin
  if (select count(*) from public.shops)<>3 then raise exception 'admin shop read'; end if;
  update public.shops set description='Admin edit' where id='00000000-0000-4000-8000-000000001012';
  get diagnostics n=row_count; if n<>1 then raise exception 'admin shop update'; end if;
  insert into public.shop_categories(name,slug) values('Test','step10-category');
  if not public.admin_set_shop_state('00000000-0000-4000-8000-000000001012','published','verified') then raise exception 'admin publication failed'; end if;
  select id into announcement from public.shop_announcements where title='Draft notice';
  if not public.admin_set_announcement_state(announcement,'published') then raise exception 'admin announcement publication failed'; end if;
  if not public.admin_set_account_status('00000000-0000-4000-8000-000000001003','suspended') then raise exception 'admin account status failed'; end if;
  begin perform public.admin_set_account_status(auth.uid(),'disabled'); raise exception 'admin self-deactivation succeeded'; exception when insufficient_privilege then null; end;
  -- Restore applicant eligibility to exercise both review branches.
  perform public.admin_set_account_status('00000000-0000-4000-8000-000000001003','active');
  select id into approval from public.shopkeeper_access_requests where requester_id='00000000-0000-4000-8000-000000001001';
  if not public.admin_review_shopkeeper_request(approval,'approved') then raise exception 'approval failed'; end if;
  if (select role from public.profiles where id='00000000-0000-4000-8000-000000001001')<>'shopkeeper' then raise exception 'approval did not promote'; end if;
  if not exists(select 1 from public.shopkeeper_assignments where user_id='00000000-0000-4000-8000-000000001001' and shop_id='00000000-0000-4000-8000-000000001011' and assignment_status='active') then raise exception 'approval did not assign'; end if;
  select id into rejection from public.shopkeeper_access_requests where requester_id='00000000-0000-4000-8000-000000001003';
  if not public.admin_review_shopkeeper_request(rejection,'rejected','Not eligible for this shop') then raise exception 'rejection failed'; end if;
  if (select request_status from public.shopkeeper_access_requests where id=rejection)<>'rejected' then raise exception 'rejection status failed'; end if;
  insert into public.shopkeeper_assignments(user_id,shop_id,assignment_status)
    values('00000000-0000-4000-8000-000000001001','00000000-0000-4000-8000-000000001012','pending');
  update public.shopkeeper_assignments set assignment_status='active'
    where user_id='00000000-0000-4000-8000-000000001001' and shop_id='00000000-0000-4000-8000-000000001012';
end $$;
reset role;

update public.profiles set account_status='suspended' where id='00000000-0000-4000-8000-000000001002';
select pg_catalog.set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000001002',true);
set local role authenticated;
do $$ declare n integer; begin
  update public.shops set description='Should not write' where id='00000000-0000-4000-8000-000000001011';
  get diagnostics n=row_count; if n<>0 then raise exception 'suspended keeper write'; end if;
end $$;
reset role;
update public.profiles set account_status='disabled' where id='00000000-0000-4000-8000-000000001002';
set local role authenticated;
do $$ declare n integer; begin
  update public.shops set description='Disabled should not write' where id='00000000-0000-4000-8000-000000001011';
  get diagnostics n=row_count; if n<>0 then raise exception 'disabled keeper write'; end if;
end $$;
reset role;
delete from public.profiles where id='00000000-0000-4000-8000-000000001001';
select pg_catalog.set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000001001',true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.profiles)<>0 then raise exception 'missing profile visible'; end if;
  if (select count(*) from public.shops)<>2 then raise exception 'public browsing blocked for missing profile'; end if;
  begin insert into public.shopkeeper_access_requests(requester_id,shop_id) values('00000000-0000-4000-8000-000000001001','00000000-0000-4000-8000-000000001011'); raise exception 'missing profile request succeeded'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
