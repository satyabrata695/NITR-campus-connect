-- Run ONLY on an isolated local/test Supabase database with a privileged test connection.
-- psql -X -v ON_ERROR_STOP=1 -f supabase/tests/campus_foundation.sql
-- No persistent fixtures; any failed assertion aborts the transaction.
begin;
create function pg_temp.expect_failure(statement text, expected_state text)
returns void language plpgsql as $$
declare actual_state text;
begin
  begin
    execute statement;
  exception when others then
    get stacked diagnostics actual_state = returned_sqlstate;
    if actual_state = expected_state then return; end if;
    raise exception 'Expected SQLSTATE %, got % for %', expected_state, actual_state, statement;
  end;
  raise exception 'Expected failure %, but statement succeeded: %', expected_state, statement;
end;
$$;

do $$
declare
  s uuid; s2 uuid; c uuid; u uuid; a uuid; before_time timestamptz;
  t text;
begin
  insert into public.shops(name,slug,shop_type) values ('TEST ONLY','step7-test-a','restaurant') returning id into s;
  insert into public.shops(name,slug,shop_type) values ('TEST ONLY','step7-test-b','retail-store') returning id into s2;
  insert into auth.users(id) values (gen_random_uuid()) returning id into u;
  insert into public.profiles(id) values (u);
  insert into public.shopkeeper_assignments(user_id,shop_id) values(u,s);
  insert into public.catalog_categories(shop_id,name) values(s,'TEST ONLY') returning id into c;
  perform pg_temp.expect_failure($q$insert into public.shops(name,slug,shop_type) values('TEST','step7-test-a','restaurant')$q$, '23505');
  perform pg_temp.expect_failure(format('insert into public.shopkeeper_assignments(user_id,shop_id) values(%L,%L)',u,s), '23505');
  perform pg_temp.expect_failure(format('insert into public.catalog_items(shop_id,catalog_category_id,name,item_type,price) values(%L,%L,''TEST'',''food'',-1)',s,c), '23514');
  perform pg_temp.expect_failure(format('insert into public.catalog_items(shop_id,catalog_category_id,name,item_type,price) values(%L,%L,''TEST'',''food'',''NaN'')',s,c), '23514');
  perform pg_temp.expect_failure(format('insert into public.catalog_items(shop_id,catalog_category_id,name,item_type) values(%L,%L,''TEST'',''food'')',s2,c), '23503');
  perform pg_temp.expect_failure(format('insert into public.catalog_items(shop_id,catalog_category_id,name,item_type,dietary_type) values(%L,%L,''TEST'',''product'',''veg'')',s,c), '23514');
  insert into public.catalog_items(shop_id,catalog_category_id,name,item_type,price) values(s,c,'TEST nullable price','service',null);
  perform pg_temp.expect_failure(format('update public.shops set latitude=91, longitude=0 where id=%L',s), '23514');
  perform pg_temp.expect_failure(format('update public.shops set latitude=0, longitude=181 where id=%L',s), '23514');
  perform pg_temp.expect_failure(format('update public.shops set latitude=0 where id=%L',s), '23514');
  perform pg_temp.expect_failure(format('update public.shops set campus_zone_id=%L where id=%L',gen_random_uuid(),s), '23503');

  insert into public.shop_business_hours(shop_id,day_of_week,opens_at,closes_at) values(s,1,'08:00','12:00');
  -- Adjacent sessions allowed; overlaps and exact duplicates rejected.
  insert into public.shop_business_hours(shop_id,day_of_week,opens_at,closes_at) values(s,1,'12:00','15:00');
  perform pg_temp.expect_failure(format('insert into public.shop_business_hours(shop_id,day_of_week,opens_at,closes_at) values(%L,1,''08:00'',''12:00'')',s), '23P01');
  perform pg_temp.expect_failure(format('insert into public.shop_business_hours(shop_id,day_of_week,opens_at,closes_at) values(%L,1,''11:00'',''13:00'')',s), '23P01');
  perform pg_temp.expect_failure(format('insert into public.shop_business_hours(shop_id,day_of_week,is_closed) values(%L,1,true)',s), '23P01');
  perform pg_temp.expect_failure(format('insert into public.shop_business_hours(shop_id,day_of_week,opens_at,closes_at) values(%L,2,''10:00'',''10:00'')',s), '23514');
  perform pg_temp.expect_failure(format('insert into public.shop_business_hours(shop_id,day_of_week) values(%L,2)',s), '23514');
  insert into public.shop_business_hours(shop_id,day_of_week,is_closed) values(s,3,true);
  perform pg_temp.expect_failure(format('insert into public.shop_business_hours(shop_id,day_of_week,is_closed) values(%L,3,true)',s), '23P01');
  insert into public.shop_business_hours(shop_id,day_of_week,opens_at,closes_at,closes_next_day) values(s,6,'22:00','02:00',true);
  perform pg_temp.expect_failure(format('insert into public.shop_business_hours(shop_id,day_of_week,opens_at,closes_at) values(%L,0,''01:00'',''03:00'')',s), '23P01');
  insert into public.shop_business_hours(shop_id,day_of_week,opens_at,closes_at) values(s,0,'02:00','03:00');
  insert into public.shop_business_hours(shop_id,day_of_week,opens_at,closes_at,closes_next_day) values(s,4,'00:00','00:00',true);

  insert into public.shop_hours_exceptions(shop_id,exception_date,is_closed) values(s,'2030-01-01',true);
  perform pg_temp.expect_failure(format('insert into public.shop_hours_exceptions(shop_id,exception_date,opens_at,closes_at) values(%L,''2030-01-01'',''10:00'',''12:00'')',s), '23P01');
  insert into public.shop_hours_exceptions(shop_id,exception_date,opens_at,closes_at,closes_next_day) values(s,'2030-01-02','22:00','02:00',true);
  perform pg_temp.expect_failure(format('insert into public.shop_hours_exceptions(shop_id,exception_date,is_closed) values(%L,''2030-01-03'',true)',s), '23P01');
  insert into public.shop_hours_exceptions(shop_id,exception_date,opens_at,closes_at) values(s,'2030-01-03','02:00','06:00');

  perform pg_temp.expect_failure(format('insert into public.shop_announcements(shop_id,title,content,starts_at,expires_at) values(%L,''TEST'',''TEST'',''2030-01-02'',''2030-01-01'')',s), '23514');
  insert into public.shop_media(shop_id,storage_bucket,storage_path,alt_text,is_cover) values(s,'test-only','test/a','TEST',true);
  perform pg_temp.expect_failure(format('insert into public.shop_media(shop_id,storage_bucket,storage_path,alt_text,is_cover) values(%L,''test-only'',''test/b'',''TEST'',true)',s), '23505');
  insert into public.shopkeeper_access_requests(requester_id,shop_id) values(u,s);
  perform pg_temp.expect_failure(format('insert into public.shopkeeper_access_requests(requester_id,shop_id) values(%L,%L)',u,s), '23505');
  perform pg_temp.expect_failure(format('insert into public.shopkeeper_access_requests(requester_id,proposed_shop_name,request_status) values(%L,''TEST'',''approved'')',u), '23514');
  insert into public.shopkeeper_access_requests(requester_id,proposed_shop_name) values(u,'TEST UNLISTED');
  perform pg_temp.expect_failure(format('insert into public.shopkeeper_access_requests(requester_id,proposed_shop_name) values(%L,'' test unlisted '')',u), '23505');

  insert into public.shop_live_status(shop_id,status) values(s,'open');
  perform pg_temp.expect_failure(format('insert into public.shop_live_status(shop_id) values(%L)',s), '23505');
  perform pg_temp.expect_failure(format('update public.shop_live_status set expires_at=''2000-01-01'' where shop_id=%L',s), '23514');

  select updated_at into before_time from public.shops where id=s;
  update public.shops set name='TEST UPDATED' where id=s returning updated_at into before_time;
  if before_time <= transaction_timestamp() then raise exception 'Timestamp trigger did not advance'; end if;

  -- A referenced category cannot be removed; deleting its owning shop cleans up.
  perform pg_temp.expect_failure(format('delete from public.catalog_categories where id=%L',c), '23503');
  delete from public.shops where id=s2;

  foreach t in array array['profiles','campus_zones','shop_categories','shops','shop_category_assignments','shopkeeper_assignments','shopkeeper_access_requests','catalog_categories','catalog_items','shop_business_hours','shop_hours_exceptions','shop_live_status','shop_announcements','shop_media'] loop
    if not exists(select 1 from pg_class pc join pg_namespace pn on pn.oid=pc.relnamespace where pn.nspname='public' and pc.relname=t and pc.relrowsecurity and pc.relforcerowsecurity)
      then raise exception 'RLS missing for %',t; end if;
    if exists(select 1 from pg_policies where schemaname='public' and tablename=t)
      then raise exception 'Unexpected policy on %',t; end if;
    if has_table_privilege('anon','public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or has_table_privilege('authenticated','public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      then raise exception 'Unexpected client grant on %',t; end if;
  end loop;
end;
$$;

-- Verify actual SQL denial, not just metadata.
set local role anon;
do $$ begin
  begin perform * from public.profiles; raise exception 'Anonymous profile read succeeded';
  exception when insufficient_privilege then null; end;
  begin insert into public.shops(name,slug,shop_type) values('TEST','should-not-exist','restaurant');
    raise exception 'Anonymous write succeeded';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$ begin
  begin perform * from public.shopkeeper_access_requests; raise exception 'Private request read succeeded';
  exception when insufficient_privilege then null; end;
  begin update public.profiles set role='admin'; raise exception 'Role escalation succeeded';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'Step 7 assertions passed; all fixtures rolled back' as result;
