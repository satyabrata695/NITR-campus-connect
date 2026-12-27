-- Step 22: Advanced Price Management and Price History
-- Forward-only migration (local-only until explicitly approved for production).
-- Preserves all 11 prior migrations, RLS + FORCE RLS protections, Step 11 private media,
-- and Step 21 atomic administrator catalogue auditing.

begin;

-- 1. Track last confirmed price update timestamp on catalog_items without fabricating
--    timestamps for existing items. Managed exclusively by database triggers.
alter table public.catalog_items
  add column price_updated_at timestamptz;

-- 2. Tighten discount validation:
--    - Free non-discounted item: price = 0, original_price IS NULL (allowed)
--    - Price on enquiry: price IS NULL, original_price IS NULL (allowed)
--    - Discounted item: price IS NOT NULL AND price > 0 AND original_price > price
--      (prevents 0% discounts, >= 100% discounts, or discounted price >= original price).
do $$
declare
  v_con text;
begin
  for v_con in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.catalog_items'::regclass
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) like '%original_price%'
  loop
    execute format('alter table public.catalog_items drop constraint %I', v_con);
  end loop;
end;
$$;

alter table public.catalog_items
  add constraint catalog_items_valid_discount_check check (
    original_price is null
    or (price is not null and price > 0 and original_price > price)
  );

-- 3. Private append-only price history table (18th public application table).
--    Strictly RLS + FORCE RLS protected; zero client INSERT/UPDATE/DELETE grants.
create table public.catalog_price_history (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  catalog_item_id uuid not null references public.catalog_items(id) on delete cascade,
  previous_regular_price numeric(12,2),
  new_regular_price numeric(12,2),
  previous_discounted_price numeric(12,2),
  new_discounted_price numeric(12,2),
  previous_price numeric(12,2),
  new_price numeric(12,2),
  previous_unit text,
  new_unit text,
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  changed_by uuid references public.profiles(id) on delete set null,
  change_source text not null default 'direct'
    check (change_source in ('single', 'bulk', 'catalog', 'direct')),
  reason text check (reason is null or length(btrim(reason)) <= 240),
  created_at timestamptz not null default now()
);

create index catalog_price_history_shop_created_idx
  on public.catalog_price_history(shop_id, created_at desc);

create index catalog_price_history_item_created_idx
  on public.catalog_price_history(catalog_item_id, created_at desc);

alter table public.catalog_price_history enable row level security;
alter table public.catalog_price_history force row level security;

revoke all on public.catalog_price_history from public, anon, authenticated;
grant select on public.catalog_price_history to authenticated;

create policy catalog_price_history_read
  on public.catalog_price_history
  for select
  to authenticated
  using (campus_private.manage_shop(shop_id));

-- 4. Atomic database triggers on catalog_items:
--    a) BEFORE INSERT OR UPDATE: stamp price_updated_at whenever price/discount/unit changes.
--    b) AFTER INSERT OR UPDATE: atomically append to catalog_price_history (including changes
--       made via pricing workspace, bulk updates, catalogue editor, or direct authorized API).
create function campus_private.stamp_catalog_price_updated_at()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if tg_op = 'INSERT' then
    if new.price is not null then
      new.price_updated_at := now();
    else
      new.price_updated_at := null;
    end if;
    return new;
  end if;

  if new.price is distinct from old.price
     or new.original_price is distinct from old.original_price
     or new.unit is distinct from old.unit then
    new.price_updated_at := now();
  else
    new.price_updated_at := old.price_updated_at;
  end if;
  return new;
end;
$$;

alter function campus_private.stamp_catalog_price_updated_at() owner to postgres;
revoke all on function campus_private.stamp_catalog_price_updated_at() from public, anon, authenticated, service_role;

create trigger catalog_items_stamp_price_updated_at
  before insert or update on public.catalog_items
  for each row
  execute function campus_private.stamp_catalog_price_updated_at();

create function campus_private.record_catalog_price_history()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_actor uuid := auth.uid();
  v_raw_source text := nullif(btrim(coalesce(current_setting('campus.price_change_source', true), '')), '');
  v_source text;
  v_reason text := nullif(btrim(coalesce(current_setting('campus.price_change_reason', true), '')), '');
  v_prev_reg numeric(12,2);
  v_new_reg numeric(12,2);
  v_prev_disc numeric(12,2);
  v_new_disc numeric(12,2);
begin
  -- Skip service_role / unauthenticated maintenance fixtures without an authenticated actor
  if v_actor is null then
    return null;
  end if;

  if v_reason is not null then
    v_reason := left(v_reason, 240);
  end if;

  if tg_op = 'INSERT' then
    -- Only record an initial baseline price when a newly created item has a confirmed price
    if new.price is null then
      return null;
    end if;

    v_source := case
      when v_raw_source in ('single', 'bulk', 'catalog', 'direct') then v_raw_source
      else 'catalog'
    end;

    v_new_reg := coalesce(new.original_price, new.price);
    v_new_disc := case when new.original_price is not null then new.price else null end;

    insert into public.catalog_price_history (
      shop_id,
      catalog_item_id,
      previous_regular_price,
      new_regular_price,
      previous_discounted_price,
      new_discounted_price,
      previous_price,
      new_price,
      previous_unit,
      new_unit,
      currency,
      changed_by,
      change_source,
      reason
    )
    values (
      new.shop_id,
      new.id,
      null,
      v_new_reg,
      null,
      v_new_disc,
      null,
      new.price,
      null,
      new.unit,
      new.currency,
      v_actor,
      v_source,
      coalesce(v_reason, 'Initial item price')
    );

    return null;
  end if;

  -- UPDATE: record only when price, original_price, or unit actually changed
  if new.price is not distinct from old.price
     and new.original_price is not distinct from old.original_price
     and new.unit is not distinct from old.unit then
    return null;
  end if;

  v_source := case
    when v_raw_source in ('single', 'bulk', 'catalog', 'direct') then v_raw_source
    else 'direct'
  end;

  v_prev_reg := coalesce(old.original_price, old.price);
  v_new_reg := coalesce(new.original_price, new.price);
  v_prev_disc := case when old.original_price is not null then old.price else null end;
  v_new_disc := case when new.original_price is not null then new.price else null end;

  insert into public.catalog_price_history (
    shop_id,
    catalog_item_id,
    previous_regular_price,
    new_regular_price,
    previous_discounted_price,
    new_discounted_price,
    previous_price,
    new_price,
    previous_unit,
    new_unit,
    currency,
    changed_by,
    change_source,
    reason
  )
  values (
    new.shop_id,
    new.id,
    v_prev_reg,
    v_new_reg,
    v_prev_disc,
    v_new_disc,
    old.price,
    new.price,
    old.unit,
    new.unit,
    new.currency,
    v_actor,
    v_source,
    v_reason
  );

  return null;
end;
$$;

alter function campus_private.record_catalog_price_history() owner to postgres;
revoke all on function campus_private.record_catalog_price_history() from public, anon, authenticated, service_role;

create trigger catalog_items_record_price_history
  after insert or update on public.catalog_items
  for each row
  execute function campus_private.record_catalog_price_history();

-- 5. Atomic single-item price update RPC with optimistic concurrency guard & exact numeric arithmetic.
create function public.update_catalog_item_price(
  target_shop uuid,
  target_item uuid,
  new_regular_price numeric,
  new_discounted_price numeric default null,
  new_unit text default null,
  change_reason text default null,
  expected_updated_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_pub_status public.publication_status;
  v_item record;
  v_clean_unit text := nullif(btrim(coalesce(new_unit, '')), '');
  v_clean_reason text := nullif(btrim(coalesce(change_reason, '')), '');
  v_eff_price numeric(12,2);
  v_orig_price numeric(12,2);
  v_updated public.catalog_items%rowtype;
begin
  if not campus_private.manage_shop(target_shop) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select s.publication_status into v_pub_status
  from public.shops s
  where s.id = target_shop;

  if not found then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;

  if v_pub_status = 'archived' then
    raise exception 'Restore archived shop before modifying prices' using errcode = '23514';
  end if;

  if v_clean_unit is not null and length(v_clean_unit) > 48 then
    raise exception 'Unit must be 48 characters or fewer' using errcode = '22023';
  end if;

  if v_clean_reason is not null and length(v_clean_reason) > 240 then
    raise exception 'Price change reason must be 240 characters or fewer' using errcode = '22023';
  end if;

  select i.id, i.name, i.is_archived, i.updated_at
  into v_item
  from public.catalog_items i
  where i.id = target_item
    and i.shop_id = target_shop
  for update;

  if not found then
    raise exception 'Catalogue item not found in this shop' using errcode = '42501';
  end if;

  if v_item.is_archived then
    raise exception 'Restore archived item before updating its price' using errcode = '23514';
  end if;

  if expected_updated_at is not null
     and date_trunc('milliseconds', v_item.updated_at) <> date_trunc('milliseconds', expected_updated_at) then
    raise exception 'Price conflict: "%" was modified by another session. Refresh and try again.', v_item.name
      using errcode = '40001';
  end if;

  -- Validate exact monetary values (max 2 decimal places, non-negative, <= 999999.99)
  if new_regular_price is null then
    if new_discounted_price is not null then
      raise exception 'Set a regular price before adding a discounted price' using errcode = '23514';
    end if;
    v_eff_price := null;
    v_orig_price := null;
  else
    if new_regular_price = 'NaN'::numeric
       or new_regular_price < 0
       or new_regular_price > 999999.99
       or new_regular_price <> round(new_regular_price, 2) then
      raise exception 'Regular price must be between ₹0 and ₹9,99,999.99 with up to 2 decimal places'
        using errcode = '23514';
    end if;

    if new_discounted_price is null then
      v_eff_price := round(new_regular_price, 2);
      v_orig_price := null;
    else
      if new_discounted_price = 'NaN'::numeric
         or new_discounted_price <= 0
         or new_discounted_price > 999999.99
         or new_discounted_price <> round(new_discounted_price, 2) then
        raise exception 'Discounted price must be greater than ₹0 with up to 2 decimal places'
          using errcode = '23514';
      end if;

      if new_discounted_price >= new_regular_price then
        raise exception 'Discounted price must be strictly lower than the original price'
          using errcode = '23514';
      end if;

      v_eff_price := round(new_discounted_price, 2);
      v_orig_price := round(new_regular_price, 2);
    end if;
  end if;

  perform set_config('campus.price_change_source', 'single', true);
  perform set_config('campus.price_change_reason', coalesce(v_clean_reason, ''), true);

  update public.catalog_items
  set price = v_eff_price,
      original_price = v_orig_price,
      unit = v_clean_unit
  where id = target_item
    and shop_id = target_shop
  returning * into v_updated;

  perform set_config('campus.price_change_source', '', true);
  perform set_config('campus.price_change_reason', '', true);

  return jsonb_build_object(
    'id', v_updated.id,
    'price', v_updated.price,
    'originalPrice', v_updated.original_price,
    'unit', v_updated.unit,
    'updatedAt', v_updated.updated_at,
    'priceUpdatedAt', v_updated.price_updated_at
  );
end;
$$;

alter function public.update_catalog_item_price(uuid, uuid, numeric, numeric, text, text, timestamptz) owner to postgres;
revoke all on function public.update_catalog_item_price(uuid, uuid, numeric, numeric, text, text, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.update_catalog_item_price(uuid, uuid, numeric, numeric, text, text, timestamptz) to authenticated;

-- 6. Atomic bulk price update RPC with row-level FOR UPDATE locking, optimistic concurrency
--    verification, exact PostgreSQL numeric(12,2) arithmetic, and full rollback on any error.
create function public.bulk_update_catalog_prices(
  target_shop uuid,
  target_items jsonb,
  operation text,
  amount numeric,
  change_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_pub_status public.publication_status;
  v_clean_reason text := nullif(btrim(coalesce(change_reason, '')), '');
  v_requested_count integer;
  v_locked_count integer;
  v_rec record;
  v_new_price numeric(12,2);
  v_new_orig numeric(12,2);
  v_updated_count integer := 0;
begin
  if not campus_private.manage_shop(target_shop) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select s.publication_status into v_pub_status
  from public.shops s
  where s.id = target_shop;

  if not found then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;

  if v_pub_status = 'archived' then
    raise exception 'Restore archived shop before modifying prices' using errcode = '23514';
  end if;

  if operation not in ('set_fixed', 'increase_fixed', 'decrease_fixed', 'increase_percent', 'decrease_percent') then
    raise exception 'Unsupported bulk price operation' using errcode = '22023';
  end if;

  if amount is null or amount = 'NaN'::numeric or amount <> round(amount, 2) then
    raise exception 'Enter a valid numeric amount with up to 2 decimal places' using errcode = '23514';
  end if;

  if operation = 'set_fixed' then
    if amount < 0 or amount > 999999.99 then
      raise exception 'Fixed price must be between ₹0 and ₹9,99,999.99' using errcode = '23514';
    end if;
  elsif operation in ('increase_fixed', 'decrease_fixed') then
    if amount <= 0 or amount > 999999.99 then
      raise exception 'Adjustment amount must be greater than ₹0' using errcode = '23514';
    end if;
  elsif operation = 'increase_percent' then
    if amount <= 0 or amount > 500 then
      raise exception 'Percentage increase must be between 0.01%% and 500%%' using errcode = '23514';
    end if;
  elsif operation = 'decrease_percent' then
    if amount <= 0 or amount >= 100 then
      raise exception 'Percentage decrease must be greater than 0%% and less than 100%%' using errcode = '23514';
    end if;
  end if;

  if v_clean_reason is not null and length(v_clean_reason) > 240 then
    raise exception 'Price change reason must be 240 characters or fewer' using errcode = '22023';
  end if;

  if target_items is null or jsonb_typeof(target_items) <> 'array' then
    raise exception 'Select at least one catalogue item' using errcode = '22023';
  end if;

  select count(distinct (elem->>'item_id')::uuid)
  into v_requested_count
  from jsonb_array_elements(target_items) elem
  where elem ? 'item_id';

  if v_requested_count < 1 or v_requested_count > 200 then
    raise exception 'Bulk updates support between 1 and 200 items at a time' using errcode = '22023';
  end if;

  -- Lock all target rows in deterministic ID order to prevent deadlocks & verify shop ownership.
  select count(*)
  into v_locked_count
  from (
    select i.id
    from public.catalog_items i
    where i.shop_id = target_shop
      and i.id in (
        select distinct (elem->>'item_id')::uuid
        from jsonb_array_elements(target_items) elem
      )
    order by i.id
    for update
  ) locked;

  if v_locked_count <> v_requested_count then
    raise exception 'One or more selected items do not belong to this shop' using errcode = '42501';
  end if;

  perform set_config('campus.price_change_source', 'bulk', true);
  perform set_config('campus.price_change_reason', coalesce(v_clean_reason, ''), true);

  for v_rec in
    with req as (
      select distinct on ((elem->>'item_id')::uuid)
        (elem->>'item_id')::uuid as item_id,
        nullif(elem->>'expected_updated_at', '')::timestamptz as expected_updated_at
      from jsonb_array_elements(target_items) elem
      order by (elem->>'item_id')::uuid
    )
    select
      i.id,
      i.name,
      i.price,
      i.original_price,
      i.is_archived,
      i.updated_at,
      req.expected_updated_at
    from public.catalog_items i
    join req on req.item_id = i.id
    where i.shop_id = target_shop
    order by i.id
  loop
    if v_rec.is_archived then
      raise exception 'Cannot bulk-update archived item "%". Deselect or restore it first.', v_rec.name
        using errcode = '23514';
    end if;

    if v_rec.expected_updated_at is not null
       and date_trunc('milliseconds', v_rec.updated_at) <> date_trunc('milliseconds', v_rec.expected_updated_at) then
      raise exception 'Price conflict: "%" was modified by another session. Refresh and retry.', v_rec.name
        using errcode = '40001';
    end if;

    if operation = 'set_fixed' then
      v_new_price := round(amount, 2);
      v_new_orig := null;
    else
      if v_rec.price is null then
        raise exception 'Cannot apply relative price adjustment to Price-on-enquiry item "%".', v_rec.name
          using errcode = '23514';
      end if;

      if operation = 'increase_fixed' then
        v_new_price := round(v_rec.price + amount, 2);
      elsif operation = 'decrease_fixed' then
        v_new_price := round(v_rec.price - amount, 2);
      elsif operation = 'increase_percent' then
        v_new_price := round(v_rec.price * (1 + amount / 100.0), 2);
      elsif operation = 'decrease_percent' then
        v_new_price := round(v_rec.price * (1 - amount / 100.0), 2);
      end if;

      if v_new_price < 0 or v_new_price > 999999.99 then
        raise exception 'Resulting price for "%" (₹%) is out of valid range (₹0 to ₹9,99,999.99). Entire batch rolled back.',
          v_rec.name, v_new_price
          using errcode = '23514';
      end if;

      -- Preserve existing discount only if strictly valid after adjustment; otherwise clear discount
      if v_rec.original_price is not null and v_new_price > 0 and v_rec.original_price > v_new_price then
        v_new_orig := v_rec.original_price;
      else
        v_new_orig := null;
      end if;
    end if;

    update public.catalog_items
    set price = v_new_price,
        original_price = v_new_orig
    where id = v_rec.id
      and shop_id = target_shop;

    v_updated_count := v_updated_count + 1;
  end loop;

  perform set_config('campus.price_change_source', '', true);
  perform set_config('campus.price_change_reason', '', true);

  return jsonb_build_object(
    'updatedCount', v_updated_count,
    'operation', operation,
    'amount', amount
  );
end;
$$;

alter function public.bulk_update_catalog_prices(uuid, jsonb, text, numeric, text) owner to postgres;
revoke all on function public.bulk_update_catalog_prices(uuid, jsonb, text, numeric, text) from public, anon, authenticated, service_role;
grant execute on function public.bulk_update_catalog_prices(uuid, jsonb, text, numeric, text) to authenticated;

commit;
