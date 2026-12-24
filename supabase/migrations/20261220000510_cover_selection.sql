-- STEP 11 DRAFT: controlled cover designation; local only until approved.
begin;

revoke insert (is_cover) on public.shop_media from authenticated;
revoke update (is_cover) on public.shop_media from authenticated;

create function public.set_shop_cover_image(target_shop uuid, target_media uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog as $$
begin
  if not campus_private.manage_shop(target_shop) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  -- Serialize concurrent cover changes for this shop without a global lock.
  perform 1 from public.shops s where s.id = target_shop for update;
  if not found then return false; end if;
  if target_media is not null and not exists (
    select 1 from public.shop_media m where m.id = target_media and m.shop_id = target_shop
      and m.catalog_item_id is null and m.storage_path ~ '/(cover|gallery)/'
  ) then
    raise exception 'Image is not eligible as shop cover' using errcode = '23514';
  end if;
  update public.shop_media set is_cover = false where shop_id = target_shop and is_cover;
  if target_media is not null then
    update public.shop_media set is_cover = true where id = target_media and shop_id = target_shop;
  end if;
  return true;
end $$;
alter function public.set_shop_cover_image(uuid, uuid) owner to postgres;
revoke all on function public.set_shop_cover_image(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.set_shop_cover_image(uuid, uuid) to authenticated;

commit;
