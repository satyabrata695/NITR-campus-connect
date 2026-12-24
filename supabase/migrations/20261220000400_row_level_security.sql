-- Step 10 draft: transactional RLS/grants. Apply remotely only after review and tests.
begin;
-- Force RLS remains enabled on all 14 application tables.
grant usage on schema campus_private to anon, authenticated;
create function campus_private.active_role() returns public.profile_role language sql stable security definer set search_path=pg_catalog as $$ select p.role from public.profiles p where p.id=auth.uid() and p.account_status='active' $$;
create function campus_private.is_admin() returns boolean language sql stable security definer set search_path=pg_catalog as $$ select coalesce(campus_private.active_role()='admin',false) $$;
create function campus_private.public_shop(shop uuid) returns boolean language sql stable security definer set search_path=pg_catalog as $$ select exists(select 1 from public.shops s where s.id=shop and s.publication_status='published' and s.verification_status='verified') $$;
create function campus_private.manage_shop(shop uuid) returns boolean language sql stable security definer set search_path=pg_catalog as $$ select case when auth.uid() is null then false when campus_private.is_admin() then true when campus_private.active_role()='shopkeeper' then exists(select 1 from public.shopkeeper_assignments a join public.shops s on s.id=a.shop_id where a.user_id=auth.uid() and a.shop_id=shop and a.assignment_status='active' and s.publication_status<>'archived') else false end $$;
create function campus_private.view_shop(shop uuid) returns boolean language sql stable security definer set search_path=pg_catalog as $$ select campus_private.public_shop(shop) or campus_private.manage_shop(shop) $$;
alter function campus_private.active_role() owner to postgres;
alter function campus_private.is_admin() owner to postgres;
alter function campus_private.public_shop(uuid) owner to postgres;
alter function campus_private.manage_shop(uuid) owner to postgres;
alter function campus_private.view_shop(uuid) owner to postgres;
revoke all on function campus_private.active_role() from public,anon,authenticated,service_role;
revoke all on function campus_private.is_admin() from public,anon,authenticated,service_role;
revoke all on function campus_private.public_shop(uuid) from public,anon,authenticated,service_role;
revoke all on function campus_private.manage_shop(uuid) from public,anon,authenticated,service_role;
revoke all on function campus_private.view_shop(uuid) from public,anon,authenticated,service_role;
grant execute on function campus_private.active_role(),campus_private.is_admin(),campus_private.public_shop(uuid),campus_private.manage_shop(uuid),campus_private.view_shop(uuid) to anon,authenticated;
-- Existing Step 7 client grants are revoked first; no table-level UPDATE grant is used.
revoke all on public.profiles from public,anon,authenticated;
grant select on public.profiles to authenticated;
grant insert (full_name,avatar_url) on public.profiles to authenticated;
grant update (full_name,avatar_url) on public.profiles to authenticated;
create policy profiles_read on public.profiles for select to authenticated using (id=auth.uid() or campus_private.is_admin());
create policy profiles_insert on public.profiles for insert to authenticated with check (id=auth.uid() and campus_private.active_role() is not null);
create policy profiles_update on public.profiles for update to authenticated using (id=auth.uid() and campus_private.active_role() is not null) with check (id=auth.uid() and campus_private.active_role() is not null);
revoke all on public.campus_zones from public,anon,authenticated;
grant select on public.campus_zones to anon,authenticated;
grant insert (name,slug,description,sort_order,is_active) on public.campus_zones to authenticated;
grant update (name,slug,description,sort_order,is_active) on public.campus_zones to authenticated;
grant delete on public.campus_zones to authenticated;
create policy campus_zones_read on public.campus_zones for select to anon,authenticated using (is_active or campus_private.is_admin());
create policy campus_zones_insert on public.campus_zones for insert to authenticated with check (campus_private.is_admin());
create policy campus_zones_update on public.campus_zones for update to authenticated using (campus_private.is_admin()) with check (campus_private.is_admin());
create policy campus_zones_delete on public.campus_zones for delete to authenticated using (campus_private.is_admin());
revoke all on public.shop_categories from public,anon,authenticated;
grant select on public.shop_categories to anon,authenticated;
grant insert (name,slug,description,icon_key,sort_order,is_active) on public.shop_categories to authenticated;
grant update (name,slug,description,icon_key,sort_order,is_active) on public.shop_categories to authenticated;
grant delete on public.shop_categories to authenticated;
create policy shop_categories_read on public.shop_categories for select to anon,authenticated using (is_active or campus_private.is_admin());
create policy shop_categories_insert on public.shop_categories for insert to authenticated with check (campus_private.is_admin());
create policy shop_categories_update on public.shop_categories for update to authenticated using (campus_private.is_admin()) with check (campus_private.is_admin());
create policy shop_categories_delete on public.shop_categories for delete to authenticated using (campus_private.is_admin());
revoke all on public.shops from public,anon,authenticated;
grant select on public.shops to anon,authenticated;
grant insert (name,slug,shop_type,catalog_mode,campus_zone_id,short_description,description,location_description,latitude,longitude,contact_phone,contact_email,contact_note,price_range,is_featured) on public.shops to authenticated;
grant update (name,slug,shop_type,catalog_mode,campus_zone_id,short_description,description,location_description,latitude,longitude,contact_phone,contact_email,contact_note,price_range) on public.shops to authenticated;
create policy shops_read on public.shops for select to anon,authenticated using ((publication_status='published' and verification_status='verified') or campus_private.manage_shop(id));
create policy shops_insert on public.shops for insert to authenticated with check (campus_private.is_admin());
create policy shops_update on public.shops for update to authenticated using (campus_private.manage_shop(id)) with check (campus_private.manage_shop(id));
revoke all on public.shop_category_assignments from public,anon,authenticated;
grant select on public.shop_category_assignments to anon,authenticated;
grant insert (shop_id,category_id,is_primary) on public.shop_category_assignments to authenticated;
grant update (shop_id,category_id,is_primary) on public.shop_category_assignments to authenticated;
grant delete on public.shop_category_assignments to authenticated;
create policy shop_category_assignments_read on public.shop_category_assignments for select to anon,authenticated using ((campus_private.public_shop(shop_id) and exists(select 1 from public.shop_categories c where c.id=category_id and c.is_active)) or campus_private.manage_shop(shop_id));
create policy shop_category_assignments_insert on public.shop_category_assignments for insert to authenticated with check (campus_private.manage_shop(shop_id));
create policy shop_category_assignments_update on public.shop_category_assignments for update to authenticated using (campus_private.manage_shop(shop_id)) with check (campus_private.manage_shop(shop_id));
create policy shop_category_assignments_delete on public.shop_category_assignments for delete to authenticated using (campus_private.manage_shop(shop_id));
revoke all on public.shopkeeper_assignments from public,anon,authenticated;
grant select on public.shopkeeper_assignments to authenticated;
grant insert (user_id,shop_id,assignment_role,assignment_status) on public.shopkeeper_assignments to authenticated;
grant update (assignment_role,assignment_status) on public.shopkeeper_assignments to authenticated;
create policy shopkeeper_assignments_read on public.shopkeeper_assignments for select to authenticated using (user_id=auth.uid() or campus_private.is_admin());
create policy shopkeeper_assignments_insert on public.shopkeeper_assignments for insert to authenticated with check (campus_private.is_admin());
create policy shopkeeper_assignments_update on public.shopkeeper_assignments for update to authenticated using (campus_private.is_admin()) with check (campus_private.is_admin());
revoke all on public.shopkeeper_access_requests from public,anon,authenticated;
grant select on public.shopkeeper_access_requests to authenticated;
grant insert (requester_id,shop_id,proposed_shop_name,message) on public.shopkeeper_access_requests to authenticated;
create policy shopkeeper_access_requests_read on public.shopkeeper_access_requests for select to authenticated using (requester_id=auth.uid() or campus_private.is_admin());
create policy shopkeeper_access_requests_insert on public.shopkeeper_access_requests for insert to authenticated with check (requester_id=auth.uid() and campus_private.active_role() is not null and request_status='pending' and reviewed_by is null and reviewed_at is null and rejection_reason is null);
revoke all on public.catalog_categories from public,anon,authenticated;
grant select on public.catalog_categories to anon,authenticated;
grant insert (shop_id,name,description,sort_order,is_active) on public.catalog_categories to authenticated;
grant update (shop_id,name,description,sort_order,is_active) on public.catalog_categories to authenticated;
grant delete on public.catalog_categories to authenticated;
create policy catalog_categories_read on public.catalog_categories for select to anon,authenticated using ((is_active and campus_private.public_shop(shop_id)) or campus_private.manage_shop(shop_id));
create policy catalog_categories_insert on public.catalog_categories for insert to authenticated with check (campus_private.manage_shop(shop_id));
create policy catalog_categories_update on public.catalog_categories for update to authenticated using (campus_private.manage_shop(shop_id)) with check (campus_private.manage_shop(shop_id));
create policy catalog_categories_delete on public.catalog_categories for delete to authenticated using (campus_private.manage_shop(shop_id));
revoke all on public.catalog_items from public,anon,authenticated;
grant select on public.catalog_items to anon,authenticated;
grant insert (shop_id,catalog_category_id,name,description,item_type,price,original_price,currency,unit,availability_status,dietary_type,is_featured,is_active,sort_order) on public.catalog_items to authenticated;
grant update (shop_id,catalog_category_id,name,description,item_type,price,original_price,currency,unit,availability_status,dietary_type,is_featured,is_active,sort_order) on public.catalog_items to authenticated;
grant delete on public.catalog_items to authenticated;
create policy catalog_items_read on public.catalog_items for select to anon,authenticated using ((is_active and campus_private.public_shop(shop_id) and exists(select 1 from public.catalog_categories c where c.id=catalog_category_id and c.shop_id=shop_id and c.is_active)) or campus_private.manage_shop(shop_id));
create policy catalog_items_insert on public.catalog_items for insert to authenticated with check (campus_private.manage_shop(shop_id));
create policy catalog_items_update on public.catalog_items for update to authenticated using (campus_private.manage_shop(shop_id)) with check (campus_private.manage_shop(shop_id));
create policy catalog_items_delete on public.catalog_items for delete to authenticated using (campus_private.manage_shop(shop_id));
revoke all on public.shop_business_hours from public,anon,authenticated;
grant select on public.shop_business_hours to anon,authenticated;
grant insert (shop_id,day_of_week,is_closed,opens_at,closes_at,closes_next_day,sort_order,note) on public.shop_business_hours to authenticated;
grant update (shop_id,day_of_week,is_closed,opens_at,closes_at,closes_next_day,sort_order,note) on public.shop_business_hours to authenticated;
grant delete on public.shop_business_hours to authenticated;
create policy shop_business_hours_read on public.shop_business_hours for select to anon,authenticated using (campus_private.public_shop(shop_id) or campus_private.manage_shop(shop_id));
create policy shop_business_hours_insert on public.shop_business_hours for insert to authenticated with check (campus_private.manage_shop(shop_id));
create policy shop_business_hours_update on public.shop_business_hours for update to authenticated using (campus_private.manage_shop(shop_id)) with check (campus_private.manage_shop(shop_id));
create policy shop_business_hours_delete on public.shop_business_hours for delete to authenticated using (campus_private.manage_shop(shop_id));
revoke all on public.shop_hours_exceptions from public,anon,authenticated;
grant select on public.shop_hours_exceptions to anon,authenticated;
grant insert (shop_id,exception_date,is_closed,opens_at,closes_at,closes_next_day,sort_order,reason) on public.shop_hours_exceptions to authenticated;
grant update (shop_id,exception_date,is_closed,opens_at,closes_at,closes_next_day,sort_order,reason) on public.shop_hours_exceptions to authenticated;
grant delete on public.shop_hours_exceptions to authenticated;
create policy shop_hours_exceptions_read on public.shop_hours_exceptions for select to anon,authenticated using (campus_private.public_shop(shop_id) or campus_private.manage_shop(shop_id));
create policy shop_hours_exceptions_insert on public.shop_hours_exceptions for insert to authenticated with check (campus_private.manage_shop(shop_id));
create policy shop_hours_exceptions_update on public.shop_hours_exceptions for update to authenticated using (campus_private.manage_shop(shop_id)) with check (campus_private.manage_shop(shop_id));
create policy shop_hours_exceptions_delete on public.shop_hours_exceptions for delete to authenticated using (campus_private.manage_shop(shop_id));
revoke all on public.shop_live_status from public,anon,authenticated;
grant select on public.shop_live_status to anon,authenticated;
grant insert (shop_id,status,status_message,expires_at) on public.shop_live_status to authenticated;
grant update (status,status_message,expires_at) on public.shop_live_status to authenticated;
create policy shop_live_status_read on public.shop_live_status for select to anon,authenticated using ((campus_private.public_shop(shop_id) and (expires_at is null or expires_at>now())) or campus_private.manage_shop(shop_id));
create policy shop_live_status_insert on public.shop_live_status for insert to authenticated with check (campus_private.manage_shop(shop_id));
create policy shop_live_status_update on public.shop_live_status for update to authenticated using (campus_private.manage_shop(shop_id)) with check (campus_private.manage_shop(shop_id));
revoke all on public.shop_announcements from public,anon,authenticated;
grant select on public.shop_announcements to anon,authenticated;
grant insert (shop_id,title,content,announcement_type,starts_at,expires_at) on public.shop_announcements to authenticated;
grant update (shop_id,title,content,announcement_type,starts_at,expires_at) on public.shop_announcements to authenticated;
grant delete on public.shop_announcements to authenticated;
create policy shop_announcements_read on public.shop_announcements for select to anon,authenticated using ((publication_status='published' and starts_at<=now() and (expires_at is null or expires_at>now()) and campus_private.public_shop(shop_id)) or campus_private.manage_shop(shop_id));
create policy shop_announcements_insert on public.shop_announcements for insert to authenticated with check (campus_private.manage_shop(shop_id));
create policy shop_announcements_update on public.shop_announcements for update to authenticated using (campus_private.manage_shop(shop_id)) with check (campus_private.manage_shop(shop_id));
create policy shop_announcements_delete on public.shop_announcements for delete to authenticated using (campus_private.manage_shop(shop_id));
revoke all on public.shop_media from public,anon,authenticated;
grant select on public.shop_media to authenticated;
grant insert (shop_id,storage_bucket,storage_path,media_type,alt_text,sort_order,is_cover) on public.shop_media to authenticated;
grant update (shop_id,storage_bucket,storage_path,media_type,alt_text,sort_order,is_cover) on public.shop_media to authenticated;
grant delete on public.shop_media to authenticated;
create policy shop_media_read on public.shop_media for select to authenticated using (campus_private.manage_shop(shop_id));
create policy shop_media_insert on public.shop_media for insert to authenticated with check (campus_private.manage_shop(shop_id));
create policy shop_media_update on public.shop_media for update to authenticated using (campus_private.manage_shop(shop_id)) with check (campus_private.manage_shop(shop_id));
create policy shop_media_delete on public.shop_media for delete to authenticated using (campus_private.manage_shop(shop_id));
-- Protected shop publication/verification fields are changed through a narrow admin RPC.
create function public.admin_set_shop_state(target uuid, new_publication public.publication_status, new_verification public.verification_status)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
  if not campus_private.is_admin() then raise exception 'Forbidden' using errcode='42501'; end if;
  update public.shops set publication_status=new_publication, verification_status=new_verification where id=target;
  return found;
end $$;
alter function public.admin_set_shop_state(uuid,public.publication_status,public.verification_status) owner to postgres;
revoke all on function public.admin_set_shop_state(uuid,public.publication_status,public.verification_status) from public,anon,authenticated,service_role;
grant execute on function public.admin_set_shop_state(uuid,public.publication_status,public.verification_status) to authenticated;
-- Admin-only account status; never let the caller deactivate their own admin account.
create function public.admin_set_account_status(target uuid, new_status public.account_status)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
  if not campus_private.is_admin() then raise exception 'Forbidden' using errcode='42501'; end if;
  if target=auth.uid() then raise exception 'Cannot change own administrator status' using errcode='42501'; end if;
  update public.profiles set account_status=new_status where id=target;
  return found;
end $$;
alter function public.admin_set_account_status(uuid,public.account_status) owner to postgres;
revoke all on function public.admin_set_account_status(uuid,public.account_status) from public,anon,authenticated,service_role;
grant execute on function public.admin_set_account_status(uuid,public.account_status) to authenticated;
-- Announcement publication remains inaccessible through ordinary column UPDATE.
create function public.admin_set_announcement_state(target uuid, new_publication public.publication_status)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
  if not campus_private.is_admin() then raise exception 'Forbidden' using errcode='42501'; end if;
  update public.shop_announcements set publication_status=new_publication where id=target;
  return found;
end $$;
alter function public.admin_set_announcement_state(uuid,public.publication_status) owner to postgres;
revoke all on function public.admin_set_announcement_state(uuid,public.publication_status) from public,anon,authenticated,service_role;
grant execute on function public.admin_set_announcement_state(uuid,public.publication_status) to authenticated;
-- Approval and assignment creation occur in one transaction (the function call).
-- Proposed new-shop requests require a shop to exist before approval.
create function public.admin_review_shopkeeper_request(target uuid, decision public.request_status, reason text default null)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare req public.shopkeeper_access_requests%rowtype; applicant public.profiles%rowtype;
begin
  if not campus_private.is_admin() then raise exception 'Forbidden' using errcode='42501'; end if;
  if decision not in ('approved','rejected') then raise exception 'Invalid review decision' using errcode='22023'; end if;
  select * into req from public.shopkeeper_access_requests where id=target for update;
  if not found then return false; end if;
  if req.request_status<>'pending' or req.requester_id=auth.uid() then raise exception 'Request not reviewable' using errcode='42501'; end if;
  select * into applicant from public.profiles where id=req.requester_id for update;
  if not found or applicant.account_status<>'active' or applicant.role='admin' then raise exception 'Applicant not eligible' using errcode='42501'; end if;
  if decision='approved' then
    if req.shop_id is null or not exists(select 1 from public.shops s where s.id=req.shop_id and s.publication_status<>'archived') then
      raise exception 'Existing nonarchived shop required' using errcode='22023';
    end if;
    update public.shopkeeper_access_requests set request_status='approved',reviewed_by=auth.uid(),reviewed_at=now(),rejection_reason=null where id=target;
    update public.profiles set role='shopkeeper' where id=req.requester_id and role in ('student','contributor');
    insert into public.shopkeeper_assignments(user_id,shop_id,assignment_role,assignment_status,assigned_by)
      values(req.requester_id,req.shop_id,'editor','active',auth.uid())
      on conflict (user_id,shop_id) do update set assignment_role='editor',assignment_status='active',assigned_by=auth.uid();
  else
    if reason is null or length(btrim(reason))=0 then raise exception 'Rejection reason required' using errcode='22023'; end if;
    update public.shopkeeper_access_requests set request_status='rejected',reviewed_by=auth.uid(),reviewed_at=now(),rejection_reason=btrim(reason) where id=target;
  end if;
  return true;
end $$;
alter function public.admin_review_shopkeeper_request(uuid,public.request_status,text) owner to postgres;
revoke all on function public.admin_review_shopkeeper_request(uuid,public.request_status,text) from public,anon,authenticated,service_role;
grant execute on function public.admin_review_shopkeeper_request(uuid,public.request_status,text) to authenticated;
commit;
