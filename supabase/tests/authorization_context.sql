-- Isolated database only. Run after Step 7, Step 8 and Step 9 migrations.
begin;
do $$
declare u uuid := gen_random_uuid(); s uuid := gen_random_uuid();
begin
  insert into auth.users(id,raw_user_meta_data) values(u,'{"role":"admin"}');
  insert into public.shops(id,name,slug,shop_type) values(s,'Test Shop','test-step9-shop','retail-store');
  insert into public.shopkeeper_assignments(user_id,shop_id,assignment_status)
    values(u,s,'pending');
  perform set_config('request.jwt.claim.sub',u::text,true);
  if (public.current_authorization()->>'role') <> 'student' then raise exception 'metadata role escalation'; end if;
  if jsonb_array_length(public.current_authorization()->'assignments') <> 0 then raise exception 'pending assignment leaked'; end if;
  update public.profiles set role='shopkeeper' where id=u;
  update public.shopkeeper_assignments set assignment_status='active' where user_id=u;
  if jsonb_array_length(public.current_authorization()->'assignments') <> 1 then raise exception 'active assignment missing'; end if;
  update public.shopkeeper_assignments set assignment_status='revoked' where user_id=u;
  if jsonb_array_length(public.current_authorization()->'assignments') <> 0 then raise exception 'revoked assignment leaked'; end if;
  update public.profiles set account_status='suspended' where id=u;
  if (public.current_authorization()->>'account_status') <> 'suspended' then raise exception 'suspension missing'; end if;
  perform set_config('request.jwt.claim.sub','',true);
  if public.current_authorization() is not null then raise exception 'anonymous context leaked'; end if;
end $$;
set local role anon;
do $$ begin
  begin perform public.current_authorization(); raise exception 'anon EXECUTE succeeded';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
