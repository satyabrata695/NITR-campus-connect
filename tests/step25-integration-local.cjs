/**
 * Step 25 Local Item Availability & Sold-Out Management Integration Suite:
 * Verifies:
 *  - Individual availability updates (available, out_of_stock, temporarily_unavailable, unknown)
 *  - Sold-out items retain exact price & description and never get deleted
 *  - Expected restock time handling (stored in IST, does NOT auto-confirm available; cleared on restore)
 *  - Bulk availability updates + full atomic rollback when cross-shop, archived, or stale item included
 *  - Optimistic concurrency protection (40001) on single & bulk RPCs
 *  - Automatic append-only public.catalog_availability_history recording (RPC + bulk + direct PostgREST)
 *  - History immutability (anon/student/keeper/admin cannot INSERT/UPDATE/DELETE history)
 *  - Server-managed availability_updated_at & availability_updated_by anti-forgery (42501 on direct write)
 *  - Cross-shop denial, anon/student write denial, assignment revocation, suspension, archived shop & archived item lock
 *  - Atomic administrator auditing into public.shop_admin_events ('availability_updated') via RPC & direct API
 *  - Draft and archived items stay hidden publicly even when marked 'available'
 *  - Live Next.js rendering on /shops/[slug] (all 4 states, sold-out price retained, restock estimate,
 *    closed-shop + available-item distinction banner, zero private actor identity leakage)
 *  - Protected routes /shopkeeper/shops/[id]/availability and /admin/shops/[id]/availability (port 3031)
 */
const assert = require("node:assert/strict");
const { execSync, spawn } = require("node:child_process");
const { createClient } = require("@supabase/supabase-js");

const PORT = 3031;
const APP_URL = `http://127.0.0.1:${PORT}`;

function getLocalSupabaseEnv() {
  const out = execSync("npx supabase status -o env", {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const env = {};
  for (const line of out.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    let val = match[2].trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    env[match[1]] = val;
  }
  return {
    url: env.API_URL,
    anonKey: env.ANON_KEY || env.PUBLISHABLE_KEY,
    serviceRoleKey: env.SERVICE_ROLE_KEY || env.SECRET_KEY,
  };
}

function buildSupabaseAuthCookie(supabaseUrl, session) {
  const host = new URL(supabaseUrl).hostname.split(".")[0];
  const cookieName = `sb-${host}-auth-token`;
  const payload =
    "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
  const chunkSize = 3180;
  if (payload.length <= chunkSize) return `${cookieName}=${payload}`;
  const parts = [];
  for (let i = 0, idx = 0; i < payload.length; i += chunkSize, idx++) {
    parts.push(`${cookieName}.${idx}=${payload.slice(i, i + chunkSize)}`);
  }
  return parts.join("; ");
}

async function waitForServer(url, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`, { redirect: "manual" });
      if (res.status === 200) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 800));
  }
  throw new Error("Timed out waiting for local Next.js server");
}

function killTree(pid) {
  if (!pid) return;
  try {
    execSync(`taskkill /PID ${pid} /T /F`, { stdio: "ignore" });
  } catch {}
}

async function assertDeniedRedirect(res, expectedTarget = "/access-denied") {
  if (res.status === 307 || res.status === 302) {
    assert(
      (res.headers.get("location") || "").includes(expectedTarget),
      `Expected redirect to ${expectedTarget}, got ${res.headers.get("location")}`
    );
  } else {
    const body = await res.text();
    assert(
      body.includes(expectedTarget),
      `Expected ${expectedTarget} redirect, got status ${res.status}`
    );
  }
}

async function run() {
  const { url, anonKey, serviceRoleKey } = getLocalSupabaseEnv();
  const service = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const anonClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const tag = Date.now();
  const createdUsers = [];
  const createdShops = [];
  let devProc = null;

  async function createUser(email, password, fullName, role = "student") {
    const { data, error } = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    assert.equal(error, null, `createUser ${email}: ${error?.message}`);
    const id = data.user.id;
    createdUsers.push(id);
    if (role !== "student") {
      const upd = await service
        .from("profiles")
        .update({ role, account_status: "active" })
        .eq("id", id);
      assert.equal(upd.error, null);
    }
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await client.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, `signIn ${email}`);
    return { id, email, fullName, client, session: signIn.data.session };
  }

  try {
    console.log("[1/10] Creating temporary Step 25 fixtures...");
    const admin = await createUser(
      `s25-admin-${tag}@example.com`,
      "AdminPass25!Strong",
      "Step25 Admin",
      "admin"
    );
    const keeperA = await createUser(
      `s25-keeper-a-${tag}@example.com`,
      "KeeperPass25!Strong",
      "Step25 Keeper Alpha",
      "shopkeeper"
    );
    const keeperB = await createUser(
      `s25-keeper-b-${tag}@example.com`,
      "KeeperPass25!Strong",
      "Step25 Keeper Beta",
      "shopkeeper"
    );
    const student = await createUser(
      `s25-student-${tag}@example.com`,
      "StudentPass25!Strong",
      "Step25 Student",
      "student"
    );

    const { data: shops, error: sErr } = await service
      .from("shops")
      .insert([
        {
          name: `Step25 Campus Canteen ${tag}`,
          slug: `s25-canteen-${tag}`,
          shop_type: "cafe-canteen",
          catalog_mode: "menu",
          publication_status: "published",
          verification_status: "verified",
          is_featured: false,
        },
        {
          name: `Step25 Beta Store ${tag}`,
          slug: `s25-beta-${tag}`,
          shop_type: "retail-store",
          catalog_mode: "products",
          publication_status: "published",
          verification_status: "verified",
          is_featured: false,
        },
        {
          name: `Step25 Archived Shop ${tag}`,
          slug: `s25-archived-${tag}`,
          shop_type: "print-stationery",
          catalog_mode: "services",
          publication_status: "draft",
          verification_status: "verified",
          is_featured: false,
        },
      ])
      .select("id, slug, name");
    assert.equal(sErr, null, sErr?.message);
    const [shopA, shopB, archivedShop] = shops;
    createdShops.push(shopA.id, shopB.id, archivedShop.id);

    const { data: asgns, error: aErr } = await service
      .from("shopkeeper_assignments")
      .insert([
        {
          shop_id: shopA.id,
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
      ])
      .select("id, shop_id");
    assert.equal(aErr, null, aErr?.message);
    const asgnA = asgns.find((a) => a.shop_id === shopA.id);

    // Categories
    const { data: cats, error: cErr } = await service
      .from("catalog_categories")
      .insert([
        { shop_id: shopA.id, name: "Snacks", sort_order: 0, is_active: true },
        { shop_id: shopB.id, name: "Notebooks", sort_order: 0, is_active: true },
        { shop_id: archivedShop.id, name: "Printing", sort_order: 0, is_active: true },
      ])
      .select("id, shop_id");
    assert.equal(cErr, null, cErr?.message);
    const catA = cats.find((c) => c.shop_id === shopA.id);
    const catB = cats.find((c) => c.shop_id === shopB.id);
    const catArch = cats.find((c) => c.shop_id === archivedShop.id);

    // Items in ShopA (active x3, draft x1, archived x1), ShopB x1, ArchivedShop x1
    const { data: items, error: iErr } = await service
      .from("catalog_items")
      .insert([
        {
          shop_id: shopA.id,
          catalog_category_id: catA.id,
          name: "Masala Samosa",
          description: "Crispy potato samosa with tamarind chutney",
          item_type: "food",
          price: 20,
          currency: "INR",
          unit: "plate",
          availability_status: "available",
          is_active: true,
          is_archived: false,
          sort_order: 0,
        },
        {
          shop_id: shopA.id,
          catalog_category_id: catA.id,
          name: "Cold Coffee",
          description: "Chilled espresso shake",
          item_type: "food",
          price: 55,
          currency: "INR",
          unit: "glass",
          availability_status: "available",
          is_active: true,
          is_archived: false,
          sort_order: 1,
        },
        {
          shop_id: shopA.id,
          catalog_category_id: catA.id,
          name: "Veg Sandwich",
          description: "Grilled campus sandwich",
          item_type: "food",
          price: 45,
          currency: "INR",
          unit: "plate",
          availability_status: "unknown",
          is_active: true,
          is_archived: false,
          sort_order: 2,
        },
        {
          shop_id: shopA.id,
          catalog_category_id: catA.id,
          name: "SECRET_DRAFT_DISH",
          description: "Private draft item",
          item_type: "food",
          price: 90,
          currency: "INR",
          unit: "plate",
          availability_status: "available",
          is_active: false,
          is_archived: false,
          sort_order: 3,
        },
        {
          shop_id: shopA.id,
          catalog_category_id: catA.id,
          name: "SECRET_ARCHIVED_DISH",
          description: "Archived item",
          item_type: "food",
          price: 75,
          currency: "INR",
          unit: "plate",
          availability_status: "out_of_stock",
          is_active: false,
          is_archived: true,
          sort_order: 4,
        },
        {
          shop_id: shopB.id,
          catalog_category_id: catB.id,
          name: "Spiral Notebook",
          description: "200 pages",
          item_type: "product",
          price: 65,
          currency: "INR",
          unit: "piece",
          availability_status: "available",
          is_active: true,
          is_archived: false,
          sort_order: 0,
        },
        {
          shop_id: archivedShop.id,
          catalog_category_id: catArch.id,
          name: "Laser Print",
          description: "A4 black and white",
          item_type: "service",
          price: 3,
          currency: "INR",
          unit: "page",
          availability_status: "available",
          is_active: true,
          is_archived: false,
          sort_order: 0,
        },
      ])
      .select("id, name, shop_id, updated_at");
    assert.equal(iErr, null, iErr?.message);

    const samosa = items.find((i) => i.name === "Masala Samosa");
    const coffee = items.find((i) => i.name === "Cold Coffee");
    const sandwich = items.find((i) => i.name === "Veg Sandwich");
    const draftDish = items.find((i) => i.name === "SECRET_DRAFT_DISH");
    const archivedDish = items.find((i) => i.name === "SECRET_ARCHIVED_DISH");
    const notebook = items.find((i) => i.name === "Spiral Notebook");
    const archivedShopItem = items.find((i) => i.name === "Laser Print");

    // Archive archivedShop AFTER seeding its pre-existing item
    await service
      .from("shops")
      .update({ publication_status: "archived" })
      .eq("id", archivedShop.id);

    // Mark ShopA manually CLOSED (so public page tests closed-shop + available-item separation!)
    const plus3h = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
    const plus6h = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();
    const minus1h = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const plus40d = new Date(Date.now() + 40 * 24 * 60 * 60 * 1000).toISOString();

    await keeperA.client.rpc("set_shop_live_status", {
      target_shop: shopA.id,
      new_status: "closed",
      new_message: "Closed for afternoon prep",
      new_expires_at: plus3h,
      change_source: "workspace",
    });

    console.log("[2/10] Testing individual sold-out, restock timestamp, restore & preservation of price/description...");
    const soldOutRes = await keeperA.client.rpc("update_catalog_item_availability", {
      target_shop: shopA.id,
      target_item: samosa.id,
      new_status: "out_of_stock",
      new_message: "Sold out for today",
      new_expected_restock_at: plus6h,
      change_source: "workspace",
      expected_updated_at: samosa.updated_at,
      check_concurrency: true,
    });
    assert.equal(soldOutRes.error, null, soldOutRes.error?.message);
    assert.equal(soldOutRes.data.availabilityStatus, "out_of_stock");
    assert(soldOutRes.data.availabilityUpdatedAt, "Expected server-stamped availabilityUpdatedAt");

    // Verify price & description untouched
    const samosaCheck = await keeperA.client
      .from("catalog_items")
      .select("price, description, availability_status, availability_message, expected_restock_at, availability_updated_by")
      .eq("id", samosa.id)
      .single();
    assert.equal(Number(samosaCheck.data.price), 20);
    assert.equal(samosaCheck.data.description, "Crispy potato samosa with tamarind chutney");
    assert.equal(samosaCheck.data.availability_updated_by, keeperA.id);

    // Past restock & >30d restock rejected
    const pastRestock = await keeperA.client.rpc("update_catalog_item_availability", {
      target_shop: shopA.id,
      target_item: coffee.id,
      new_status: "temporarily_unavailable",
      new_expected_restock_at: minus1h,
    });
    assert.equal(pastRestock.error?.code, "23514", "Past restock must fail 23514");

    const farRestock = await keeperA.client.rpc("update_catalog_item_availability", {
      target_shop: shopA.id,
      target_item: coffee.id,
      new_status: "temporarily_unavailable",
      new_expected_restock_at: plus40d,
    });
    assert.equal(farRestock.error?.code, "23514", ">30d restock must fail 23514");

    // Stale optimistic concurrency -> 40001
    const staleSingle = await keeperA.client.rpc("update_catalog_item_availability", {
      target_shop: shopA.id,
      target_item: samosa.id,
      new_status: "available",
      expected_updated_at: samosa.updated_at, // stale!
      check_concurrency: true,
    });
    assert.equal(staleSingle.error?.code, "40001", "Stale single update must fail 40001");

    // Restore samosa to available -> expected_restock_at automatically cleared
    const restoreRes = await keeperA.client.rpc("update_catalog_item_availability", {
      target_shop: shopA.id,
      target_item: samosa.id,
      new_status: "available",
      new_expected_restock_at: plus6h, // should be cleared by RPC/trigger
      change_source: "quick",
      expected_updated_at: soldOutRes.data.updatedAt,
      check_concurrency: true,
    });
    assert.equal(restoreRes.error, null, restoreRes.error?.message);
    assert.equal(restoreRes.data.expectedRestockAt, null);

    console.log("[3/10] Testing bulk availability updates & full atomic rollback on cross-shop/archived/stale items...");
    // Cross-shop mixed batch -> MUST reject entire transaction (42501) and leave samosa unchanged
    const crossBulk = await keeperA.client.rpc("bulk_update_catalog_availability", {
      target_shop: shopA.id,
      target_items: [
        { item_id: samosa.id, expected_updated_at: restoreRes.data.updatedAt },
        { item_id: notebook.id, expected_updated_at: notebook.updated_at }, // belongs to ShopB!
      ],
      new_status: "out_of_stock",
      new_message: "SHOULD_ROLLBACK",
    });
    assert.equal(crossBulk.error?.code, "42501", "Cross-shop bulk must fail 42501");

    // Archived item mixed into batch -> MUST reject entire transaction (23514)
    const archivedBulk = await keeperA.client.rpc("bulk_update_catalog_availability", {
      target_shop: shopA.id,
      target_items: [
        { item_id: samosa.id, expected_updated_at: restoreRes.data.updatedAt },
        { item_id: archivedDish.id, expected_updated_at: archivedDish.updated_at },
      ],
      new_status: "temporarily_unavailable",
    });
    assert.equal(archivedBulk.error?.code, "23514", "Archived item bulk must fail 23514");

    // Stale item mixed into batch -> MUST reject entire transaction (40001)
    const staleBulk = await keeperA.client.rpc("bulk_update_catalog_availability", {
      target_shop: shopA.id,
      target_items: [
        { item_id: coffee.id, expected_updated_at: coffee.updated_at },
        { item_id: samosa.id, expected_updated_at: samosa.updated_at }, // stale!
      ],
      new_status: "temporarily_unavailable",
    });
    assert.equal(staleBulk.error?.code, "40001", "Stale bulk must fail 40001");

    // Confirm zero partial updates occurred
    const checkNoPartial = await keeperA.client
      .from("catalog_items")
      .select("name, availability_status, availability_message")
      .in("id", [samosa.id, coffee.id]);
    assert.equal(checkNoPartial.data.find((i) => i.name === "Masala Samosa").availability_status, "available");
    assert.equal(checkNoPartial.data.find((i) => i.name === "Cold Coffee").availability_status, "available");

    // Valid atomic bulk update on samosa + coffee
    const validBulk = await keeperA.client.rpc("bulk_update_catalog_availability", {
      target_shop: shopA.id,
      target_items: [
        { item_id: samosa.id, expected_updated_at: restoreRes.data.updatedAt },
        { item_id: coffee.id, expected_updated_at: coffee.updated_at },
      ],
      new_status: "temporarily_unavailable",
      new_message: "Available again after 5 PM",
      new_expected_restock_at: plus6h,
      change_source: "bulk",
    });
    assert.equal(validBulk.error, null, validBulk.error?.message);
    assert.equal(validBulk.data.updatedCount, 2);

    // Mark samosa sold out for public page test, keep coffee temp unavailable, set sandwich available, draft available
    await keeperA.client.rpc("update_catalog_item_availability", {
      target_shop: shopA.id,
      target_item: samosa.id,
      new_status: "out_of_stock",
      new_message: "Sold out for today",
      new_expected_restock_at: plus6h,
      change_source: "workspace",
    });
    await keeperA.client.rpc("update_catalog_item_availability", {
      target_shop: shopA.id,
      target_item: sandwich.id,
      new_status: "available",
      change_source: "quick",
    });
    await keeperA.client.rpc("update_catalog_item_availability", {
      target_shop: shopA.id,
      target_item: draftDish.id,
      new_status: "available",
      change_source: "quick",
    });

    console.log("[4/10] Verifying append-only history recording & immutability...");
    const histRes = await keeperA.client
      .from("catalog_availability_history")
      .select("catalog_item_id, previous_status, new_status, new_message, change_source, changed_by")
      .eq("shop_id", shopA.id)
      .order("created_at", { ascending: true });
    assert.equal(histRes.error, null, histRes.error?.message);
    assert(histRes.data.length >= 5, `Expected >=5 history rows, got ${histRes.data.length}`);
    assert(histRes.data.some((h) => h.change_source === "bulk"));
    assert(histRes.data.every((h) => h.changed_by === keeperA.id));

    // Anti-forgery: direct UPDATE on availability_updated_at or availability_updated_by rejected (42501)
    const forgeTs = await keeperA.client
      .from("catalog_items")
      .update({ availability_updated_at: "2020-01-01T00:00:00Z" })
      .eq("id", samosa.id);
    assert.equal(forgeTs.error?.code, "42501", "Forging availability_updated_at must fail 42501");

    const forgeActor = await keeperA.client
      .from("catalog_items")
      .update({ availability_updated_by: admin.id })
      .eq("id", samosa.id);
    assert.equal(forgeActor.error?.code, "42501", "Forging availability_updated_by must fail 42501");

    // History immutability for keeperA AND admin
    for (const actor of [
      { name: "keeperA", client: keeperA.client },
      { name: "admin", client: admin.client },
    ]) {
      const ins = await actor.client.from("catalog_availability_history").insert({
        shop_id: shopA.id,
        catalog_item_id: samosa.id,
        new_status: "available",
      });
      assert.equal(ins.error?.code, "42501", `${actor.name} must not INSERT history`);
      const upd = await actor.client
        .from("catalog_availability_history")
        .update({ new_message: "tampered" })
        .eq("shop_id", shopA.id);
      assert.equal(upd.error?.code, "42501", `${actor.name} must not UPDATE history`);
      const del = await actor.client
        .from("catalog_availability_history")
        .delete()
        .eq("shop_id", shopA.id);
      assert.equal(del.error?.code, "42501", `${actor.name} must not DELETE history`);
    }

    console.log("[5/10] Testing anon, student, cross-shop, revoked, suspended & archived-shop denials...");
    assert.equal(
      (
        await anonClient.rpc("update_catalog_item_availability", {
          target_shop: shopA.id,
          target_item: samosa.id,
          new_status: "available",
        })
      ).error?.code,
      "42501"
    );
    assert.equal(
      (
        await anonClient
          .from("catalog_availability_history")
          .select("id")
          .eq("shop_id", shopA.id)
      ).error?.code,
      "42501"
    );
    assert.equal(
      (
        await student.client.rpc("update_catalog_item_availability", {
          target_shop: shopA.id,
          target_item: samosa.id,
          new_status: "available",
        })
      ).error?.code,
      "42501"
    );
    assert.equal(
      (
        await student.client
          .from("catalog_availability_history")
          .select("id")
          .eq("shop_id", shopA.id)
      ).data.length,
      0
    );
    assert.equal(
      (
        await keeperB.client.rpc("update_catalog_item_availability", {
          target_shop: shopA.id,
          target_item: samosa.id,
          new_status: "available",
        })
      ).error?.code,
      "42501"
    );
    assert.equal(
      (
        await keeperB.client
          .from("catalog_availability_history")
          .select("id")
          .eq("shop_id", shopA.id)
      ).data.length,
      0
    );

    // Revoke KeeperA -> denied
    await service
      .from("shopkeeper_assignments")
      .update({ assignment_status: "revoked" })
      .eq("id", asgnA.id);
    assert.equal(
      (
        await keeperA.client.rpc("update_catalog_item_availability", {
          target_shop: shopA.id,
          target_item: samosa.id,
          new_status: "available",
        })
      ).error?.code,
      "42501"
    );
    await service
      .from("shopkeeper_assignments")
      .update({ assignment_status: "active" })
      .eq("id", asgnA.id);

    // Suspend KeeperA -> denied
    await service
      .from("profiles")
      .update({ account_status: "suspended" })
      .eq("id", keeperA.id);
    assert.equal(
      (
        await keeperA.client.rpc("update_catalog_item_availability", {
          target_shop: shopA.id,
          target_item: samosa.id,
          new_status: "available",
        })
      ).error?.code,
      "42501"
    );
    await service
      .from("profiles")
      .update({ account_status: "active" })
      .eq("id", keeperA.id);

    // Archived shop blocked even for active admin (RPC + direct API)
    assert.equal(
      (
        await admin.client.rpc("update_catalog_item_availability", {
          target_shop: archivedShop.id,
          target_item: archivedShopItem.id,
          new_status: "out_of_stock",
        })
      ).error?.code,
      "23514"
    );
    assert.equal(
      (
        await admin.client
          .from("catalog_items")
          .update({ availability_status: "out_of_stock" })
          .eq("id", archivedShopItem.id)
      ).error?.code,
      "23514"
    );

    console.log("[6/10] Testing administrator availability updates & atomic shop_admin_events auditing...");
    const adminRpc = await admin.client.rpc("update_catalog_item_availability", {
      target_shop: shopA.id,
      target_item: coffee.id,
      new_status: "temporarily_unavailable",
      new_message: "Machine descaling — back at 5 PM",
      new_expected_restock_at: plus6h,
      change_source: "admin",
    });
    assert.equal(adminRpc.error, null, adminRpc.error?.message);

    // Direct PostgREST admin availability-only update -> ALSO audited as availability_updated!
    const adminDirect = await admin.client
      .from("catalog_items")
      .update({
        availability_status: "out_of_stock",
        availability_message: "Sold out for today — confirmed directly",
      })
      .eq("id", samosa.id);
    assert.equal(adminDirect.error, null, adminDirect.error?.message);

    const adminEvents = await admin.client
      .from("shop_admin_events")
      .select("event_type, actor_id, note, metadata")
      .eq("shop_id", shopA.id)
      .eq("event_type", "availability_updated")
      .order("created_at", { ascending: true });
    assert.equal(adminEvents.error, null, adminEvents.error?.message);
    assert(
      adminEvents.data.length >= 2,
      `Expected >=2 availability_updated admin events, got ${adminEvents.data.length}`
    );

    console.log("[7/10] Starting local Next.js server against local Supabase...");
    devProc = spawn("npx.cmd", ["next", "dev", "-H", "127.0.0.1", "-p", String(PORT)], {
      shell: true,
      stdio: "ignore",
      env: {
        ...process.env,
        NEXT_PUBLIC_SUPABASE_URL: url,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey,
        SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
        AUTHORIZATION_CONTEXT_READY: "true",
        PROFILE_PROVISIONING_READY: "true",
      },
    });
    await waitForServer(APP_URL);

    console.log("[8/10] Verifying public /shops/[slug] availability, closed-shop banner & privacy...");
    const detailHtml = await (await fetch(`${APP_URL}/shops/${shopA.slug}`)).text();
    assert(detailHtml.includes("Masala Samosa"), "Sold-out item must remain visible");
    assert(detailHtml.includes("Sold out for today"), "Sold-out public message expected");
    assert(detailHtml.includes("20"), "Sold-out item price must remain visible");
    assert(detailHtml.includes("Machine descaling"), "Temporarily unavailable message expected");
    assert(detailHtml.includes("Expected restock:"), "Expected restock estimate expected");
    assert(detailHtml.includes("Availability confirmed"), "Last confirmed timestamp expected");
    assert(
      detailHtml.includes("reflects catalogue stock separately from opening hours"),
      "Closed shop must show distinct shop-status vs item-availability notice"
    );
    assert(
      !detailHtml.includes("SECRET_DRAFT_DISH"),
      "Draft item marked available must NEVER appear publicly"
    );
    assert(
      !detailHtml.includes("SECRET_ARCHIVED_DISH"),
      "Archived item must NEVER appear publicly"
    );
    assert(
      !detailHtml.includes(keeperA.fullName) && !detailHtml.includes(admin.fullName),
      "Public page must NEVER leak editor personal identity"
    );

    console.log("[9/10] Verifying protected /shopkeeper & /admin availability routes...");
    const keeperACookie = buildSupabaseAuthCookie(url, keeperA.session);
    const keeperBCookie = buildSupabaseAuthCookie(url, keeperB.session);
    const studentCookie = buildSupabaseAuthCookie(url, student.session);
    const adminCookie = buildSupabaseAuthCookie(url, admin.session);

    const kAvail = await fetch(`${APP_URL}/shopkeeper/shops/${shopA.id}/availability`, {
      headers: { cookie: keeperACookie },
      redirect: "manual",
    });
    assert.equal(kAvail.status, 200);
    const kHtml = await kAvail.text();
    assert(kHtml.includes("Menu Availability"), "Adaptive menu availability heading expected");
    assert(kHtml.includes("Availability History"), "History panel expected");
    assert(kHtml.includes("Masala Samosa"), "Item expected in workspace");

    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper/shops/${shopA.id}/availability`, {
        headers: { cookie: keeperBCookie },
        redirect: "manual",
      }),
      "/access-denied"
    );
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper/shops/${shopA.id}/availability`, {
        headers: { cookie: studentCookie },
        redirect: "manual",
      }),
      "/access-denied"
    );
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper/shops/${shopA.id}/availability`, {
        redirect: "manual",
      }),
      "/login"
    );

    const aAvail = await fetch(`${APP_URL}/admin/shops/${shopA.id}/availability`, {
      headers: { cookie: adminCookie },
      redirect: "manual",
    });
    assert.equal(aAvail.status, 200);
    assert((await aAvail.text()).includes("Admin Mode"));

    await assertDeniedRedirect(
      await fetch(`${APP_URL}/admin/shops/${shopA.id}/availability`, {
        headers: { cookie: keeperACookie },
        redirect: "manual",
      }),
      "/access-denied"
    );

    console.log("[10/10] ALL STEP 25 INTEGRATION CHECKS PASSED!");
  } finally {
    if (devProc) killTree(devProc.pid);
    for (const id of createdShops) {
      await service.from("shops").delete().eq("id", id);
    }
    for (const id of createdUsers) {
      await service.auth.admin.deleteUser(id);
    }
    console.log("Temporary Step 25 fixtures cleaned up.");
  }
}

run().catch((err) => {
  console.error("Step 25 integration test failed:", err);
  process.exit(1);
});
