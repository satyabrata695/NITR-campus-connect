-- STEP 11 DRAFT: local validation required; DO NOT push to production yet.
-- All durable writes are server-mediated so image decoding is mandatory.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('campus-images', 'campus-images', false, 8388608, array['image/webp'])
on conflict (id) do nothing;

-- Keep the existing shop_media table and one-cover partial unique index.
alter table public.catalog_items add constraint catalog_items_shop_id_id_key unique (shop_id, id);
alter table public.shop_media add column catalog_item_id uuid;
alter table public.shop_media add constraint shop_media_item_same_shop_fk
  foreign key (shop_id, catalog_item_id) references public.catalog_items (shop_id, id) on delete restrict;
alter table public.shop_media add constraint shop_media_path_scope_check check (
  storage_bucket = 'campus-images' and (
    (catalog_item_id is null and storage_path ~ ('^shops/' || shop_id::text || '/(cover|gallery|menus)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$')) or
    (catalog_item_id is not null and storage_path ~ ('^shops/' || shop_id::text || '/items/' || catalog_item_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'))
  )
);
create index shop_media_catalog_item_idx on public.shop_media(catalog_item_id) where catalog_item_id is not null;

-- Legacy avatar_url is left intact, but new managed avatars use a durable path.
alter table public.profiles add column avatar_storage_path text;
alter table public.profiles add constraint profile_avatar_path_check check (
  avatar_storage_path is null or
  avatar_storage_path ~ ('^users/' || id::text || '/avatar/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$')
);
revoke update (avatar_url) on public.profiles from authenticated;
revoke insert (avatar_url) on public.profiles from authenticated;

-- Prevent metadata from pointing to a nonexistent object. Metadata is inserted
-- only after the server has uploaded and decoded/normalized the image.
create function campus_private.assert_shop_media_object() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = new.storage_bucket and o.name = new.storage_path
  ) then
    raise exception 'Image object does not exist' using errcode = '23514';
  end if;
  return new;
end $$;
alter function campus_private.assert_shop_media_object() owner to postgres;
revoke all on function campus_private.assert_shop_media_object() from public, anon, authenticated, service_role;
create trigger assert_shop_media_object before insert or update of storage_bucket, storage_path
on public.shop_media for each row execute function campus_private.assert_shop_media_object();

-- A private bucket never gives public URL access. This helper is used only for
-- allowed download/sign operations, not list/copy/move or writes.
create function campus_private.can_read_image(target_bucket text, target_path text)
returns boolean language plpgsql stable security definer set search_path = pg_catalog as $$
declare target_shop uuid;
declare target_user uuid;
begin
  if target_bucket <> 'campus-images' then return false; end if;
  if target_path ~ '^users/[0-9a-f-]{36}/avatar/[0-9a-f-]{36}\.webp$' then
    target_user := split_part(target_path, '/', 2)::uuid;
    return target_user = auth.uid() and campus_private.active_role() is not null
      and exists (select 1 from public.profiles p where p.id = target_user and p.avatar_storage_path = target_path);
  end if;
  if target_path !~ '^shops/[0-9a-f-]{36}/(cover|gallery|menus|items)/' then return false; end if;
  target_shop := split_part(target_path, '/', 2)::uuid;
  if campus_private.manage_shop(target_shop) then return true; end if;
  return campus_private.public_shop(target_shop) and exists (
    select 1 from public.shop_media m
    where m.shop_id = target_shop and m.storage_bucket = target_bucket and m.storage_path = target_path
      and (
        m.catalog_item_id is null or exists (
          select 1 from public.catalog_items i
          join public.catalog_categories c on c.id = i.catalog_category_id and c.shop_id = i.shop_id
          where i.id = m.catalog_item_id and i.shop_id = target_shop and i.is_active and c.is_active
        )
      )
  );
exception when invalid_text_representation then return false;
end $$;
alter function campus_private.can_read_image(text, text) owner to postgres;
revoke all on function campus_private.can_read_image(text, text) from public, anon, authenticated, service_role;
grant execute on function campus_private.can_read_image(text, text) to anon, authenticated;

-- Operation-aware SELECT prevents ordinary listing and signed-upload creation.
create policy campus_images_read on storage.objects for select to anon, authenticated
using (
  bucket_id = 'campus-images' and
  storage.allow_any_operation(array[
    'storage.object.get_authenticated', 'storage.object.sign',
    'storage.object.sign_many', 'object.get_authenticated_info'
  ]) and
  campus_private.can_read_image(bucket_id, name)
);
-- No INSERT/UPDATE/DELETE policies: normal clients cannot bypass image validation,
-- overwrite, move, or delete durable objects. A guarded server workflow owns writes.

grant select on public.shop_media to anon;
grant insert (catalog_item_id) on public.shop_media to authenticated;
grant update (catalog_item_id) on public.shop_media to authenticated;
create policy shop_media_public_read on public.shop_media for select to anon, authenticated
using (
  campus_private.public_shop(shop_id) and
  (catalog_item_id is null or exists (
    select 1 from public.catalog_items i
    join public.catalog_categories c on c.id = i.catalog_category_id and c.shop_id = i.shop_id
    where i.id = public.shop_media.catalog_item_id and i.shop_id = public.shop_media.shop_id and i.is_active and c.is_active
  ))
);

commit;
