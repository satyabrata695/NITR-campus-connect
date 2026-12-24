-- Isolated test database only. psql -X -v ON_ERROR_STOP=1 -f this-file
begin;
do $$
declare test_id uuid := gen_random_uuid(); profile_row public.profiles;
begin
  insert into auth.users(id, raw_user_meta_data)
  values (test_id, '{"full_name":"  Test Profile  ","role":"admin","account_status":"suspended","approved":true}');
  select * into strict profile_row from public.profiles where id=test_id;
  if profile_row.role <> 'student' or profile_row.account_status <> 'active' or profile_row.full_name <> 'Test Profile' then
    raise exception 'Unsafe profile defaults or metadata mapping';
  end if;
  if (select count(*) from public.profiles where id=test_id) <> 1 then raise exception 'Duplicate profile'; end if;
  update auth.users set raw_user_meta_data='{"role":"admin"}' where id=test_id;
  if (select role from public.profiles where id=test_id) <> 'student' then raise exception 'Role escalation'; end if;
  delete from auth.users where id=test_id;
  if exists(select 1 from public.profiles where id=test_id) then raise exception 'Profile cascade failed'; end if;
  test_id := gen_random_uuid();
  insert into auth.users(id,raw_user_meta_data) values(test_id,'{"full_name":{"unsafe":"object"}}');
  if (select full_name from public.profiles where id=test_id) is not null then raise exception 'Non-string name accepted'; end if;
end $$;
rollback;
