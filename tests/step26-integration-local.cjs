/**
 * Step 26 local-only database and PostgREST integration suite.
 * Requires `npx supabase start` in this repository. Refuses non-loopback URLs.
 * Creates temporary local Auth users, shops, catalogue items and Storage objects;
 * removes all fixtures in finally. Never reads .env.local credentials.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { execFileSync, execSync } = require("node:child_process");
const { createClient } = require("@supabase/supabase-js");

function getLocalEnv() {
  const output = execSync("npx supabase status -o env", {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    windowsHide: true,
  });
  const values = {};
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    values[match[1]] = match[2].trim().replace(/^['"]|['"]$/g, "");
  }
  const url = values.API_URL;
  assert(url, "Supabase status did not return API_URL.");
  const host = new URL(url).hostname;
  assert(
    host === "127.0.0.1" || host === "localhost" || host === "::1",
    `Refusing non-local Supabase URL host: ${host}`
  );
  const anonKey = values.ANON_KEY || values.PUBLISHABLE_KEY;
  const serviceKey = values.SERVICE_ROLE_KEY || values.SECRET_KEY;
  assert(anonKey && serviceKey, "Local Supabase keys were not returned.");
  return { url, anonKey, serviceKey };
}

function queryLocalDb(sql) {
  return execFileSync(
    "docker",
    [
      "exec",
      "supabase_db_NITR_campus_connect",
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-Atc",
      sql,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
  ).trim();
}

async function run() {
  const { url, anonKey, serviceKey } = getLocalEnv();
  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const anon = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const users = [];
  const shops = [];
  const paths = [];
  const clients = {};

  async function makeUser(label, role = "student", suspended = false) {
    const email = `step26-${label}-${suffix}@example.test`;
    const password = `S26!${suffix}Aa9`;
    const { data, error } = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `Step 26 ${label}` },
    });
    assert.equal(error, null, `Create ${label}: ${error?.message}`);
    const id = data.user.id;
    users.push(id);
    if (role !== "student" || suspended) {
      const update = await service
        .from("profiles")
        .update({ role, account_status: suspended ? "suspended" : "active" })
        .eq("id", id);
      assert.equal(update.error, null, `Set ${label} role/status`);
    }
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signed = await client.auth.signInWithPassword({ email, password });
    assert.equal(signed.error, null, `Sign in ${label}`);
    clients[label] = client;
    return { id, client };
  }

  async function save(client, shopId, input) {
    return client.rpc("save_shop_announcement", {
      target_shop: shopId,
      announcement_id: input.id ?? null,
      p_title: input.title,
      p_content: input.content ?? "Step 26 local integration fixture.",
      p_announcement_type: input.type ?? "notice",
      p_category: input.category ?? "general",
      p_publication_status: input.status ?? "published",
      p_is_pinned: input.isPinned ?? false,
      p_show_upcoming_publicly: input.showUpcoming ?? false,
      p_starts_at: input.startsAt ?? null,
      p_expires_at: input.expiresAt ?? null,
      p_discount_type: input.discountType ?? null,
      p_discount_value: input.discountValue ?? null,
      p_promo_badge: input.badge ?? null,
      p_linked_items: input.items ?? [],
      expected_updated_at: input.expectedUpdatedAt ?? null,
      check_concurrency: input.checkConcurrency ?? false,
    });
  }

  try {
    // 1. Audit all 21 public tables for RLS + FORCE RLS
    const tableCount = Number(
      queryLocalDb(
        "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'"
      )
    );
    assert.equal(tableCount, 21, `Expected 21 public tables, found ${tableCount}`);

    const unprotected = queryLocalDb(
      "select n.nspname || '.' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and (not c.relrowsecurity or not c.relforcerowsecurity) order by 1"
    );
    assert.equal(
      unprotected,
      "",
      `Public tables missing RLS or FORCE RLS: ${unprotected}`
    );

    const admin = await makeUser("admin", "admin");
    const keeperA = await makeUser("keeper-a", "shopkeeper");
    const keeperB = await makeUser("keeper-b", "shopkeeper");
    const student = await makeUser("student");
    const suspended = await makeUser("suspended", "shopkeeper", true);

    const { data: shopRows, error: shopError } = await service
      .from("shops")
      .insert([
        {
          name: `S26 Shop A ${suffix}`,
          slug: `s26-a-${suffix}`,
          shop_type: "cafe-canteen",
          catalog_mode: "menu",
          publication_status: "published",
          verification_status: "verified",
          is_featured: false,
        },
        {
          name: `S26 Shop B ${suffix}`,
          slug: `s26-b-${suffix}`,
          shop_type: "retail-store",
          catalog_mode: "products",
          publication_status: "published",
          verification_status: "verified",
          is_featured: false,
        },
        {
          name: `S26 Draft Shop ${suffix}`,
          slug: `s26-draft-${suffix}`,
          shop_type: "cafe-canteen",
          catalog_mode: "menu",
          publication_status: "draft",
          verification_status: "unverified",
          is_featured: false,
        },
      ])
      .select("id, slug");
    assert.equal(shopError, null, `Create shops: ${shopError?.message}`);
    const shopA = shopRows[0];
    const shopB = shopRows[1];
    const shopDraft = shopRows[2];
    shops.push(shopA.id, shopB.id, shopDraft.id);

    const assignments = await service.from("shopkeeper_assignments").insert([
      {
        shop_id: shopA.id,
        user_id: keeperA.id,
        assignment_role: "manager",
        assignment_status: "active",
        assigned_by: admin.id,
      },
      {
        shop_id: shopDraft.id,
        user_id: keeperA.id,
        assignment_role: "manager",
        assignment_status: "active",
        assigned_by: admin.id,
      },
      {
        shop_id: shopB.id,
        user_id: keeperB.id,
        assignment_role: "manager",
        assignment_status: "active",
        assigned_by: admin.id,
      },
      {
        shop_id: shopA.id,
        user_id: suspended.id,
        assignment_role: "manager",
        assignment_status: "active",
        assigned_by: admin.id,
      },
    ]);
    assert.equal(assignments.error, null, "Create scoped assignments");

    const { data: categories, error: categoryError } = await service
      .from("catalog_categories")
      .insert([
        { shop_id: shopA.id, name: `S26 Items ${suffix}`, is_active: true },
        { shop_id: shopB.id, name: `S26 Items B ${suffix}`, is_active: true },
      ])
      .select("id, shop_id");
    assert.equal(categoryError, null, "Create item categories");
    const catA = categories.find((row) => row.shop_id === shopA.id);
    const catB = categories.find((row) => row.shop_id === shopB.id);
    const { data: items, error: itemError } = await service
      .from("catalog_items")
      .insert([
        {
          shop_id: shopA.id,
          catalog_category_id: catA.id,
          name: `S26 Cold Coffee ${suffix}`,
          item_type: "food",
          price: 100,
          original_price: null,
          currency: "INR",
          availability_status: "available",
          is_active: true,
          is_archived: false,
        },
        {
          shop_id: shopA.id,
          catalog_category_id: catA.id,
          name: `S26 Sandwich ${suffix}`,
          item_type: "food",
          price: 80,
          original_price: null,
          currency: "INR",
          availability_status: "out_of_stock",
          is_active: true,
          is_archived: false,
        },
        {
          shop_id: shopB.id,
          catalog_category_id: catB.id,
          name: `S26 Item B ${suffix}`,
          item_type: "product",
          price: 100,
          currency: "INR",
          availability_status: "available",
          is_active: true,
          is_archived: false,
        },
      ])
      .select("id, shop_id, name");
    assert.equal(itemError, null, "Create catalogue items");
    const itemA = items.find((row) => row.name.includes("Cold Coffee"));
    const itemSoldOut = items.find((row) => row.name.includes("Sandwich"));
    const itemB = items.find((row) => row.shop_id === shopB.id);
    const now = Date.now();
    const iso = (offset) => new Date(now + offset).toISOString();

    // 2. Scheduled public preview appears; hidden scheduled content & draft-shop content do not.
    const futurePublicTitle = `S26 Future public ${suffix}`;
    const futurePublic = await save(keeperA.client, shopA.id, {
      title: futurePublicTitle,
      startsAt: iso(60 * 60 * 1000),
      expiresAt: iso(2 * 60 * 60 * 1000),
      showUpcoming: true,
    });
    assert.equal(futurePublic.error, null, `Save scheduled preview: ${futurePublic.error?.message}`);

    const futurePrivateTitle = `S26 Future private ${suffix}`;
    const futurePrivate = await save(keeperA.client, shopA.id, {
      title: futurePrivateTitle,
      startsAt: iso(60 * 60 * 1000),
      expiresAt: iso(2 * 60 * 60 * 1000),
      showUpcoming: false,
    });
    assert.equal(futurePrivate.error, null, `Save private schedule: ${futurePrivate.error?.message}`);

    const draftShopAnn = await save(keeperA.client, shopDraft.id, {
      title: `S26 Draft shop notice ${suffix}`,
      startsAt: iso(-60 * 1000),
      status: "published",
    });
    assert.equal(draftShopAnn.error, null, "Save published notice on draft shop");

    const publicRows = await anon
      .from("shop_announcements")
      .select("id, title")
      .in("id", [futurePublic.data.id, futurePrivate.data.id, draftShopAnn.data.id]);
    assert.equal(publicRows.error, null, `Anon public read: ${publicRows.error?.message}`);
    assert.deepEqual(
      publicRows.data.map((row) => row.id),
      [futurePublic.data.id],
      "Only scheduled public preview on published+verified shop may be readable by anon"
    );

    // 3. Column-level privacy: anon cannot read moderation_note or actor UUID columns
    const anonPrivateCols = await anon
      .from("shop_announcements")
      .select("id, moderation_note")
      .eq("id", futurePublic.data.id);
    assert(anonPrivateCols.error, "Anon must be blocked from selecting moderation_note");

    // 4. Direct client writes to shop_announcements and shop_announcement_items are denied
    const directAnnInsert = await keeperA.client.from("shop_announcements").insert({
      shop_id: shopA.id,
      title: "Bypass",
      content: "Direct insert must fail",
    });
    assert(directAnnInsert.error, "Direct client INSERT into shop_announcements must fail");

    const directLinkInsert = await keeperA.client.from("shop_announcement_items").insert({
      shop_id: shopA.id,
      announcement_id: futurePublic.data.id,
      catalog_item_id: itemA.id,
    });
    assert(directLinkInsert.error, "Direct client INSERT into shop_announcement_items must fail");

    // 5. Legacy Step 10 RPC admin_set_announcement_state is revoked
    const legacyAdminRpc = await admin.client.rpc("admin_set_announcement_state", {
      target_announcement: futurePublic.data.id,
      new_status: "archived",
    });
    assert(legacyAdminRpc.error, "Legacy admin_set_announcement_state must be revoked");

    // 6. Expired announcement is hidden by RLS even when publication state says published.
    const expired = await save(keeperA.client, shopA.id, {
      title: `S26 Expired ${suffix}`,
      startsAt: iso(-2 * 60 * 60 * 1000),
      expiresAt: iso(-60 * 60 * 1000),
    });
    assert.equal(expired.error, null, "Save expired announcement fixture");
    const expiredRead = await anon
      .from("shop_announcements")
      .select("id")
      .eq("id", expired.data.id)
      .maybeSingle();
    assert.equal(expiredRead.error, null);
    assert.equal(expiredRead.data, null, "Expired content must be hidden");

    // 7. Promotion persistence, base price preservation, overlap rejection (23P01), invalid discounts, cross-shop denial
    const offer = await save(keeperA.client, shopA.id, {
      title: `S26 Twenty percent ${suffix}`,
      type: "offer",
      category: "discount_offer",
      discountType: "percentage",
      discountValue: 20,
      startsAt: iso(-60 * 1000),
      expiresAt: iso(60 * 60 * 1000),
      items: [{ item_id: itemA.id, promo_price: null }],
    });
    assert.equal(offer.error, null, `Publish offer: ${offer.error?.message}`);

    const anonOfferItems = await anon
      .from("shop_announcement_items")
      .select("announcement_id, catalog_item_id")
      .eq("announcement_id", offer.data.id);
    assert.equal(anonOfferItems.error, null);
    assert.equal(anonOfferItems.data.length, 1, "Public can read active offer linked items");

    const baseItem = await service
      .from("catalog_items")
      .select("price, original_price")
      .eq("id", itemA.id)
      .single();
    assert.equal(baseItem.error, null);
    assert.equal(Number(baseItem.data.price), 100);
    assert.equal(baseItem.data.original_price, null);

    // Special price offer on a DIFFERENT item (sold-out item keeps its sold-out status)
    const specialOffer = await save(keeperA.client, shopA.id, {
      title: `S26 Special Price ${suffix}`,
      type: "offer",
      category: "daily_special",
      discountType: "special_price",
      discountValue: 65,
      startsAt: iso(-60 * 1000),
      expiresAt: iso(60 * 60 * 1000),
      items: [{ item_id: itemSoldOut.id, promo_price: 59 }],
    });
    assert.equal(specialOffer.error, null, `Special price offer: ${specialOffer.error?.message}`);
    const soldOutCheck = await service
      .from("catalog_items")
      .select("availability_status, price")
      .eq("id", itemSoldOut.id)
      .single();
    assert.equal(soldOutCheck.data.availability_status, "out_of_stock", "Offer must never alter sold-out state");

    const overlap = await save(keeperA.client, shopA.id, {
      title: `S26 Overlap ${suffix}`,
      type: "offer",
      category: "festival_offer",
      discountType: "fixed_amount",
      discountValue: 10,
      startsAt: iso(0),
      expiresAt: iso(30 * 60 * 1000),
      items: [{ item_id: itemA.id, promo_price: null }],
    });
    assert.equal(overlap.error?.code, "23P01", "Overlapping offer must fail with 23P01");

    const invalidAmount = await save(keeperA.client, shopA.id, {
      title: `S26 Invalid fixed amount ${suffix}`,
      type: "offer",
      category: "discount_offer",
      discountType: "fixed_amount",
      discountValue: 101,
      startsAt: iso(0),
      items: [{ item_id: itemA.id, promo_price: null }],
    });
    assert(invalidAmount.error, "Excessive discount must fail");

    const wrongShopLink = await save(keeperA.client, shopA.id, {
      title: `S26 Wrong shop item ${suffix}`,
      type: "offer",
      category: "discount_offer",
      discountType: "percentage",
      discountValue: 10,
      startsAt: iso(0),
      items: [{ item_id: itemB.id, promo_price: null }],
    });
    assert(wrongShopLink.error, "Cross-shop item link must fail");

    // 8. Lifecycle transitions + optimistic concurrency (40001)
    const pinRes = await keeperA.client.rpc("transition_shop_announcement", {
      target_shop: shopA.id,
      announcement_id: specialOffer.data.id,
      transition_action: "toggle_pin",
      expected_updated_at: specialOffer.data.updatedAt,
      check_concurrency: true,
    });
    assert.equal(pinRes.error, null, `Toggle pin: ${pinRes.error?.message}`);
    assert.equal(pinRes.data.isPinned, true);

    // Stale expected_updated_at must fail with 40001
    const staleUpdate = await save(keeperA.client, shopA.id, {
      id: specialOffer.data.id,
      title: `S26 Stale ${suffix}`,
      type: "offer",
      category: "daily_special",
      expectedUpdatedAt: "2020-01-01T00:00:00.000Z",
      checkConcurrency: true,
    });
    assert.equal(staleUpdate.error?.code, "40001", "Stale update must fail with 40001");

    // cancel_early expires active offer immediately & hides from anon
    const cancelEarly = await keeperA.client.rpc("transition_shop_announcement", {
      target_shop: shopA.id,
      announcement_id: specialOffer.data.id,
      transition_action: "cancel_early",
    });
    assert.equal(cancelEarly.error, null, `Cancel early: ${cancelEarly.error?.message}`);
    const afterCancelAnon = await anon
      .from("shop_announcements")
      .select("id")
      .eq("id", specialOffer.data.id)
      .maybeSingle();
    assert.equal(afterCancelAnon.data, null, "Cancelled-early offer must disappear from public view");

    // extend_expiry brings it back into validity
    const extendRes = await keeperA.client.rpc("transition_shop_announcement", {
      target_shop: shopA.id,
      announcement_id: specialOffer.data.id,
      transition_action: "extend_expiry",
      new_expires_at: iso(3 * 60 * 60 * 1000),
    });
    assert.equal(extendRes.error, null, `Extend expiry: ${extendRes.error?.message}`);

    // archive & restore to draft
    const archRes = await keeperA.client.rpc("transition_shop_announcement", {
      target_shop: shopA.id,
      announcement_id: specialOffer.data.id,
      transition_action: "archive",
    });
    assert.equal(archRes.error, null, "Archive announcement");
    assert.equal(archRes.data.publicationStatus, "archived");
    const restoreRes = await keeperA.client.rpc("transition_shop_announcement", {
      target_shop: shopA.id,
      announcement_id: specialOffer.data.id,
      transition_action: "restore",
    });
    assert.equal(restoreRes.error, null, "Restore announcement");
    assert.equal(restoreRes.data.publicationStatus, "draft");

    // 9. Anonymous, student, cross-shop, suspended, and revoked assignment denials
    const anonWrite = await anon.rpc("save_shop_announcement", {
      target_shop: shopA.id,
      p_title: `S26 Anonymous ${suffix}`,
      p_content: "Denied",
    });
    assert(anonWrite.error, "Anonymous RPC write must fail");
    const studentWrite = await save(student.client, shopA.id, {
      title: `S26 Student ${suffix}`,
      startsAt: iso(0),
    });
    assert(studentWrite.error, "Student write must fail");
    const crossShopWrite = await save(keeperB.client, shopA.id, {
      title: `S26 Cross shop ${suffix}`,
      startsAt: iso(0),
    });
    assert(crossShopWrite.error, "Unassigned shopkeeper write must fail");
    const suspendedWrite = await save(clients.suspended, shopA.id, {
      title: `S26 Suspended ${suffix}`,
      startsAt: iso(0),
    });
    assert(suspendedWrite.error, "Suspended account write must fail");

    const revUser = await makeUser("revoked", "shopkeeper");
    const revokedAssign = await service.from("shopkeeper_assignments").insert({
      shop_id: shopA.id,
      user_id: revUser.id,
      assignment_role: "manager",
      assignment_status: "active",
      assigned_by: admin.id,
    });
    assert.equal(revokedAssign.error, null);
    const revoke = await service
      .from("shopkeeper_assignments")
      .update({ assignment_status: "revoked" })
      .eq("shop_id", shopA.id)
      .eq("user_id", revUser.id);
    assert.equal(revoke.error, null);
    const revokedWrite = await save(revUser.client, shopA.id, {
      title: `S26 Revoked ${suffix}`,
      startsAt: iso(0),
    });
    assert(revokedWrite.error, "Revoked assignment write must fail");

    // Shopkeeper cannot run admin-only moderation action
    const keeperModerate = await keeperA.client.rpc("transition_shop_announcement", {
      target_shop: shopA.id,
      announcement_id: offer.data.id,
      transition_action: "moderate_unpublish",
      moderation_note: "Shopkeeper attempt",
    });
    assert.equal(keeperModerate.error?.code, "42501", "Non-admin moderation must fail");

    // 10. Admin moderation + atomic shop_admin_events audit record + linked items hidden after moderation
    const moderate = await admin.client.rpc("transition_shop_announcement", {
      target_shop: shopA.id,
      announcement_id: offer.data.id,
      transition_action: "moderate_unpublish",
      new_expires_at: null,
      moderation_note: "Local Step 26 moderation integration check.",
      expected_updated_at: null,
      check_concurrency: false,
    });
    assert.equal(moderate.error, null, `Admin moderation RPC: ${moderate.error?.message}`);
    const audit = await service
      .from("shop_admin_events")
      .select("id, actor_id, shop_id, event_type, note")
      .eq("shop_id", shopA.id)
      .eq("event_type", "announcement_moderated")
      .ilike("note", `%${suffix}%`)
      .maybeSingle();
    assert.equal(audit.error, null);
    assert(audit.data, "Moderation audit record must be committed");
    assert.equal(audit.data.actor_id, admin.id);

    const moderatedLinksAnon = await anon
      .from("shop_announcement_items")
      .select("announcement_id")
      .eq("announcement_id", offer.data.id);
    assert.equal(moderatedLinksAnon.data.length, 0, "Moderated offer items must be hidden from anon");

    // 11. Private Storage authorization:
    //     - Private scheduled announcement image: readable ONLY by assigned manager/admin, denied to anon/student/other shopkeeper.
    //     - Public upcoming announcement image: readable by anon as well as manager.
    const privateImagePath = `shops/${shopA.id}/announcements/${futurePrivate.data.id}/${crypto.randomUUID()}.webp`;
    const upPriv = await service.storage
      .from("campus-images")
      .upload(privateImagePath, Buffer.from("local-step26-private-img"), {
        contentType: "image/webp",
        upsert: false,
      });
    assert.equal(upPriv.error, null, "Upload private announcement Storage fixture");
    paths.push(privateImagePath);

    const attachPriv = await keeperA.client.rpc("set_shop_announcement_image", {
      target_shop: shopA.id,
      announcement_id: futurePrivate.data.id,
      new_storage_path: privateImagePath,
      new_alt_text: "Private scheduled notice image",
    });
    assert.equal(attachPriv.error, null, `Attach private image: ${attachPriv.error?.message}`);

    const ownerPrivImg = await keeperA.client.storage.from("campus-images").download(privateImagePath);
    assert.equal(ownerPrivImg.error, null, "Assigned manager can read private announcement image");
    const otherPrivImg = await keeperB.client.storage.from("campus-images").download(privateImagePath);
    assert(otherPrivImg.error, "Unassigned manager must NOT read private announcement image");
    const studentPrivImg = await student.client.storage.from("campus-images").download(privateImagePath);
    assert(studentPrivImg.error, "Student must NOT read private announcement image");
    const anonPrivImg = await anon.storage.from("campus-images").download(privateImagePath);
    assert(anonPrivImg.error, "Anon must NOT read private announcement image");

    const publicImagePath = `shops/${shopA.id}/announcements/${futurePublic.data.id}/${crypto.randomUUID()}.webp`;
    const upPub = await service.storage
      .from("campus-images")
      .upload(publicImagePath, Buffer.from("local-step26-public-img"), {
        contentType: "image/webp",
        upsert: false,
      });
    assert.equal(upPub.error, null, "Upload public announcement Storage fixture");
    paths.push(publicImagePath);

    const attachPub = await keeperA.client.rpc("set_shop_announcement_image", {
      target_shop: shopA.id,
      announcement_id: futurePublic.data.id,
      new_storage_path: publicImagePath,
      new_alt_text: "Public scheduled preview image",
    });
    assert.equal(attachPub.error, null, "Attach public preview image");
    const publicImg = await anon.storage.from("campus-images").download(publicImagePath);
    assert.equal(publicImg.error, null, "Public scheduled preview image must be readable by anon");

    // 12. Archived shop blocks announcement writes while preserving existing records
    const archiveShop = await service
      .from("shops")
      .update({ publication_status: "archived" })
      .eq("id", shopDraft.id);
    assert.equal(archiveShop.error, null);
    const archivedShopWrite = await save(keeperA.client, shopDraft.id, {
      title: `S26 Archived shop blocked ${suffix}`,
      startsAt: iso(0),
    });
    assert(archivedShopWrite.error, "Archived shop must reject announcement writes");

    console.log(
      "PASS: Step 26 local PostgREST/RPC, 21-table RLS+FORCE RLS, column privacy, scheduling, expiry, pricing constraints, concurrency (40001), overlap (23P01), authorization, moderation audit, archived-shop guard, and private Storage checks."
    );
  } finally {
    if (paths.length) {
      try {
        await service.storage.from("campus-images").remove(paths);
      } catch {}
    }
    for (const shopId of shops.reverse()) {
      try {
        await service.from("shops").delete().eq("id", shopId);
      } catch {}
    }
    for (const id of users.reverse()) {
      try {
        await service.auth.admin.deleteUser(id);
      } catch {}
    }
  }
}

run().catch((error) => {
  console.error("Step 26 local integration suite failed:", error?.message ?? error);
  process.exitCode = 1;
});
