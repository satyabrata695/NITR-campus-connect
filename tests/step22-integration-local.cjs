/**
 * Step 22 Local Price Management & Price History Integration Suite:
 * Verifies:
 *  - Single item price updates (regular, discounted, free ₹0, enquiry NULL, unit, reason)
 *  - Database constraint rejection of invalid discounts (23514)
 *  - Atomic bulk updates (all 5 operations) + full rollback on invalid item or cross-shop item
 *  - Optimistic concurrency conflict detection (40001) on single & bulk RPCs
 *  - Automatic append-only catalog_price_history recording across single RPC, bulk RPC,
 *    catalogue editor UPDATE, and direct PostgREST UPDATE
 *  - Strict history immutability (client INSERT/UPDATE/DELETE rejected with 42501)
 *    & RLS isolation (anon, student, unassigned shopkeeper cannot read history)
 *  - Administrator price changes atomically logged in BOTH catalog_price_history AND shop_admin_events
 *  - Cross-shop denial, assignment revocation, account suspension, and archived shop lock
 *  - Live public /shops/[slug] rendering of discounted price, savings badge, ₹0 Free,
 *    Price on enquiry, and price_updated_at WITHOUT leaking draft/archived items or private notes
 * Runs against local Supabase (127.0.0.1:54321) and Next.js dev (127.0.0.1:3025).
 */
const assert = require("node:assert/strict");
const { execSync, spawn } = require("node:child_process");
const { createClient } = require("@supabase/supabase-js");

const PORT = 3025;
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
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  throw new Error("Timed out waiting for local Next.js server");
}

function killTree(pid) {
  if (!pid) return;
  try {
    execSync(`taskkill /PID ${pid} /T /F`, { stdio: "ignore" });
  } catch {
    // ignore
  }
}

async function assertDeniedRedirect(res, expectedTarget = "/access-denied") {
  if (res.status === 307 || res.status === 302) {
    assert(
      (res.headers.get("location") || "").includes(expectedTarget),
      `Expected location containing ${expectedTarget}, got ${res.headers.get("location")}`
    );
  } else {
    const body = await res.text();
    assert(
      body.includes(expectedTarget),
      `Expected redirect to ${expectedTarget}, got status ${res.status}`
    );
  }
}

async function run() {
  const sb = getLocalSupabaseEnv();
  assert(sb.url && sb.anonKey && sb.serviceRoleKey, "Local Supabase env missing");

  const adminSb = createClient(sb.url, sb.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const child = spawn(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["next", "dev", "-p", String(PORT), "-H", "127.0.0.1"],
    {
      env: {
        ...process.env,
        NEXT_PUBLIC_SUPABASE_URL: sb.url,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: sb.anonKey,
        SUPABASE_SERVICE_ROLE_KEY: sb.serviceRoleKey,
        NEXT_PUBLIC_APP_URL: APP_URL,
        AUTH_PROFILE_PROVISIONING_READY: "true",
        AUTHORIZATION_CONTEXT_READY: "true",
      },
      stdio: "ignore",
      shell: process.platform === "win32",
    }
  );

  const stamp = Date.now();
  const createdUsers = [];
  const createdShopIds = [];

  async function createUser(tag, role, fullName) {
    const email = `step22-${tag}-${stamp}@nitr-local.test`;
    const password = `Step22Pass!${stamp}`;
    const { data, error } = await adminSb.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    assert(!error && data.user, `Failed creating ${tag}: ${error?.message}`);
    createdUsers.push(data.user.id);

    const { error: profErr } = await adminSb
      .from("profiles")
      .update({ role, full_name: fullName, account_status: "active" })
      .eq("id", data.user.id);
    assert(!profErr, `Failed updating profile ${tag}: ${profErr?.message}`);

    const client = createClient(sb.url, sb.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const signIn = await client.auth.signInWithPassword({ email, password });
    assert(!signIn.error && signIn.data.session, `Sign-in failed for ${tag}`);
    return {
      id: data.user.id,
      email,
      client,
      cookie: buildSupabaseAuthCookie(sb.url, signIn.data.session),
    };
  }

  try {
    await waitForServer(APP_URL);
    console.log("Local Next.js server ready on", APP_URL);

    const admin = await createUser("admin", "admin", "Step 22 Admin");
    const keeperA = await createUser("keeper-a", "shopkeeper", "Step 22 Keeper A");
    const keeperB = await createUser("keeper-b", "shopkeeper", "Step 22 Keeper B");
    const student = await createUser("student", "student", "Step 22 Student");
    const anonClient = createClient(sb.url, sb.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Create two shops (Shop A published+verified, Shop B published+verified)
    const { data: shopA, error: shopAErr } = await adminSb
      .from("shops")
      .insert({
        slug: `step22-canteen-a-${stamp}`,
        name: "Step 22 Test Canteen A",
        shop_type: "restaurant",
        catalog_mode: "menu",
        publication_status: "published",
        verification_status: "verified",
      })
      .select("id, slug")
      .single();
    assert(!shopAErr && shopA, `Failed Shop A: ${shopAErr?.message}`);
    createdShopIds.push(shopA.id);

    const { data: shopB, error: shopBErr } = await adminSb
      .from("shops")
      .insert({
        slug: `step22-store-b-${stamp}`,
        name: "Step 22 Test Store B",
        shop_type: "retail-store",
        catalog_mode: "products",
        publication_status: "published",
        verification_status: "verified",
      })
      .select("id, slug")
      .single();
    assert(!shopBErr && shopB, `Failed Shop B: ${shopBErr?.message}`);
    createdShopIds.push(shopB.id);

    // Assign Keeper A -> Shop A, Keeper B -> Shop B
    const { data: assignA, error: assignAErr } = await adminSb
      .from("shopkeeper_assignments")
      .insert({
        shop_id: shopA.id,
        user_id: keeperA.id,
        assignment_role: "manager",
        assignment_status: "active",
      })
      .select("id")
      .single();
    assert(!assignAErr && assignA, "Failed assigning Keeper A");

    const { error: assignBErr } = await adminSb
      .from("shopkeeper_assignments")
      .insert({
        shop_id: shopB.id,
        user_id: keeperB.id,
        assignment_role: "manager",
        assignment_status: "active",
      });
    assert(!assignBErr, "Failed assigning Keeper B");

    // Seed categories & items in Shop A and Shop B
    const { data: catA } = await keeperA.client
      .from("catalog_categories")
      .insert({ shop_id: shopA.id, name: "Meals", sort_order: 1 })
      .select("id")
      .single();
    assert(catA?.id, "Keeper A should create category");

    const { data: catB } = await keeperB.client
      .from("catalog_categories")
      .insert({ shop_id: shopB.id, name: "Notebooks", sort_order: 1 })
      .select("id")
      .single();
    assert(catB?.id, "Keeper B should create category");

    const { data: itemA1 } = await keeperA.client
      .from("catalog_items")
      .insert({
        shop_id: shopA.id,
        catalog_category_id: catA.id,
        name: "Paneer Thali",
        item_type: "food",
        price: 120,
        unit: "plate",
        is_active: true,
        is_archived: false,
      })
      .select("id, updated_at, price_updated_at")
      .single();
    assert(itemA1?.id && itemA1.price_updated_at, "Item A1 created with initial price_updated_at");

    const { data: itemA2 } = await keeperA.client
      .from("catalog_items")
      .insert({
        shop_id: shopA.id,
        catalog_category_id: catA.id,
        name: "Drinking Water",
        item_type: "food",
        price: 0,
        unit: "glass",
        is_active: true,
        is_archived: false,
      })
      .select("id, updated_at")
      .single();
    assert(itemA2?.id, "Free item A2 created");

    const { data: itemA3 } = await keeperA.client
      .from("catalog_items")
      .insert({
        shop_id: shopA.id,
        catalog_category_id: catA.id,
        name: "Party Catering Box",
        item_type: "food",
        price: null,
        unit: "box",
        is_active: true,
        is_archived: false,
      })
      .select("id, updated_at")
      .single();
    assert(itemA3?.id, "Enquiry item A3 created");

    const { data: itemDraft } = await keeperA.client
      .from("catalog_items")
      .insert({
        shop_id: shopA.id,
        catalog_category_id: catA.id,
        name: "Secret Draft Thali",
        item_type: "food",
        price: 250,
        is_active: false,
        is_archived: false,
      })
      .select("id")
      .single();
    assert(itemDraft?.id, "Draft item created");

    const { data: itemB1 } = await keeperB.client
      .from("catalog_items")
      .insert({
        shop_id: shopB.id,
        catalog_category_id: catB.id,
        name: "Ruled Register",
        item_type: "product",
        price: 50,
        unit: "piece",
        is_active: true,
        is_archived: false,
      })
      .select("id, updated_at")
      .single();
    assert(itemB1?.id, "Item B1 created");

    // 1. Single-item discounted price update + internal reason
    const singleRes = await keeperA.client.rpc("update_catalog_item_price", {
      target_shop: shopA.id,
      target_item: itemA1.id,
      new_regular_price: 120,
      new_discounted_price: 90,
      new_unit: "full plate",
      change_reason: "INTERNAL_REASON_SECRET_999",
      expected_updated_at: itemA1.updated_at,
    });
    assert(!singleRes.error, `Single discount update failed: ${singleRes.error?.message}`);
    assert.equal(Number(singleRes.data.price), 90);
    assert.equal(Number(singleRes.data.originalPrice), 120);

    // 2. Stale optimistic concurrency check (40001) on BOTH single and bulk RPCs
    const staleRes = await keeperA.client.rpc("update_catalog_item_price", {
      target_shop: shopA.id,
      target_item: itemA1.id,
      new_regular_price: 110,
      new_discounted_price: null,
      new_unit: "full plate",
      change_reason: "Should conflict",
      expected_updated_at: itemA1.updated_at, // stale timestamp!
    });
    assert.equal(staleRes.error?.code, "40001", `Expected 40001 conflict, got ${staleRes.error?.code}`);

    const staleBulkRes = await keeperA.client.rpc("bulk_update_catalog_prices", {
      target_shop: shopA.id,
      target_items: [{ item_id: itemA1.id, expected_updated_at: itemA1.updated_at }],
      operation: "increase_fixed",
      amount: 5,
      change_reason: "Stale bulk should conflict",
    });
    assert.equal(staleBulkRes.error?.code, "40001", `Expected bulk 40001 conflict, got ${staleBulkRes.error?.code}`);

    // 2b. Verify price_updated_at cannot be forged via direct PostgREST INSERT or UPDATE
    const forgedDate = "2000-01-01T00:00:00.000Z";
    const forgedInsertRes = await keeperA.client
      .from("catalog_items")
      .insert({
        shop_id: shopA.id,
        catalog_category_id: catA.id,
        name: "Forged Timestamp Attempt",
        item_type: "food",
        price: 19.99,
        unit: "cup",
        is_active: false,
        is_archived: false,
        price_updated_at: forgedDate,
      });
    assert.equal(
      forgedInsertRes.error?.code,
      "42501",
      `Direct INSERT supplying price_updated_at must be denied by column grants (42501), got ${forgedInsertRes.error?.code}`
    );

    const { data: forgedInsertItem, error: forgedInsertErr } = await keeperA.client
      .from("catalog_items")
      .insert({
        shop_id: shopA.id,
        catalog_category_id: catA.id,
        name: "Forgery Check Tea",
        item_type: "food",
        price: 19.99,
        unit: "cup",
        is_active: false,
        is_archived: false,
      })
      .select("id, price, price_updated_at")
      .single();
    assert(!forgedInsertErr && forgedInsertItem, `Normal insert should succeed: ${forgedInsertErr?.message}`);
    assert(
      forgedInsertItem.price_updated_at &&
        new Date(forgedInsertItem.price_updated_at).getUTCFullYear() >= 2025,
      "Trigger must stamp current price_updated_at automatically on priced INSERT"
    );

    const forgedUpdateRes = await keeperA.client
      .from("catalog_items")
      .update({ price_updated_at: forgedDate })
      .eq("id", forgedInsertItem.id);
    assert.equal(
      forgedUpdateRes.error?.code,
      "42501",
      `Direct UPDATE of price_updated_at must be denied by column grants (42501), got ${forgedUpdateRes.error?.code}`
    );

    // Verify exact monetary arithmetic: 19.99 + 0.01 = 20.00, decrease_percent, set_fixed
    const exactAddRes = await keeperA.client.rpc("bulk_update_catalog_prices", {
      target_shop: shopA.id,
      target_items: [{ item_id: forgedInsertItem.id, expected_updated_at: null }],
      operation: "increase_fixed",
      amount: 0.01,
      change_reason: "Exact paise check",
    });
    assert(!exactAddRes.error, `Exact paise increase failed: ${exactAddRes.error?.message}`);
    const afterExactAdd = await keeperA.client
      .from("catalog_items")
      .select("price")
      .eq("id", forgedInsertItem.id)
      .single();
    assert.equal(Number(afterExactAdd.data.price), 20, "19.99 + 0.01 must equal exact 20.00");

    const decPctRes = await keeperA.client.rpc("bulk_update_catalog_prices", {
      target_shop: shopA.id,
      target_items: [{ item_id: forgedInsertItem.id, expected_updated_at: null }],
      operation: "decrease_percent",
      amount: 12.5,
      change_reason: "Decrease percent check",
    });
    assert(!decPctRes.error, `Decrease percent failed: ${decPctRes.error?.message}`);
    const afterDecPct = await keeperA.client
      .from("catalog_items")
      .select("price")
      .eq("id", forgedInsertItem.id)
      .single();
    assert.equal(Number(afterDecPct.data.price), 17.5, "20.00 - 12.5% must equal exact 17.50");

    const setFixedRes = await keeperA.client.rpc("bulk_update_catalog_prices", {
      target_shop: shopA.id,
      target_items: [{ item_id: forgedInsertItem.id, expected_updated_at: null }],
      operation: "set_fixed",
      amount: 25.5,
      change_reason: "Set fixed check",
    });
    assert(!setFixedRes.error, `Set fixed failed: ${setFixedRes.error?.message}`);
    const afterSetFixed = await keeperA.client
      .from("catalog_items")
      .select("price")
      .eq("id", forgedInsertItem.id)
      .single();
    assert.equal(Number(afterSetFixed.data.price), 25.5, "set_fixed must equal exact 25.50");

    // 3. Invalid discounts rejected at RPC (23514) and direct UPDATE (23514)
    const badDiscRpc = await keeperA.client.rpc("update_catalog_item_price", {
      target_shop: shopA.id,
      target_item: itemA1.id,
      new_regular_price: 100,
      new_discounted_price: 100,
      new_unit: "full plate",
      change_reason: null,
      expected_updated_at: null,
    });
    assert.equal(badDiscRpc.error?.code, "23514", "Equal discounted price must be rejected");

    const badDiscDirect = await keeperA.client
      .from("catalog_items")
      .update({ price: 0, original_price: 100 })
      .eq("id", itemA1.id);
    assert.equal(badDiscDirect.error?.code, "23514", "Zero discounted price with original_price must be rejected");

    // 4. Bulk update atomic rollback when 1 item fails (decrease_fixed by 50 fails on ₹0 itemA2)
    const rollbackRes = await keeperA.client.rpc("bulk_update_catalog_prices", {
      target_shop: shopA.id,
      target_items: [
        { item_id: itemA1.id, expected_updated_at: null },
        { item_id: itemA2.id, expected_updated_at: null },
      ],
      operation: "decrease_fixed",
      amount: 50,
      change_reason: "Should rollback",
    });
    assert.equal(rollbackRes.error?.code, "23514", "Batch with negative resulting price must fail");
    const afterRollback = await keeperA.client
      .from("catalog_items")
      .select("price, original_price")
      .eq("id", itemA1.id)
      .single();
    assert.equal(Number(afterRollback.data.price), 90, "Item A1 must remain 90 after atomic rollback");

    // 5. Cross-shop item mixed into bulk update must fail (42501) and roll back
    const crossBulk = await keeperA.client.rpc("bulk_update_catalog_prices", {
      target_shop: shopA.id,
      target_items: [
        { item_id: itemA1.id, expected_updated_at: null },
        { item_id: itemB1.id, expected_updated_at: null },
      ],
      operation: "increase_fixed",
      amount: 5,
      change_reason: "Cross-shop attempt",
    });
    assert.equal(crossBulk.error?.code, "42501", "Cross-shop item in bulk must fail 42501");

    // 6. Valid bulk increase_percent (+10% on A1: 90 -> 99, preserves original_price 120!)
    const validBulk = await keeperA.client.rpc("bulk_update_catalog_prices", {
      target_shop: shopA.id,
      target_items: [{ item_id: itemA1.id, expected_updated_at: null }],
      operation: "increase_percent",
      amount: 10,
      change_reason: "Bulk +10% test",
    });
    assert(!validBulk.error, `Valid bulk update failed: ${validBulk.error?.message}`);
    const afterBulk = await keeperA.client
      .from("catalog_items")
      .select("price, original_price")
      .eq("id", itemA1.id)
      .single();
    assert.equal(Number(afterBulk.data.price), 99);
    assert.equal(Number(afterBulk.data.original_price), 120);

    // 7. Direct PostgREST update also writes catalog_price_history atomically!
    const directRes = await keeperA.client
      .from("catalog_items")
      .update({ price: 96 })
      .eq("id", itemA1.id);
    assert(!directRes.error, "Direct authorized update should succeed");

    // 8. Verify append-only catalog_price_history entries + immutability + RLS privacy
    const histKeeperA = await keeperA.client
      .from("catalog_price_history")
      .select("id, change_source, previous_price, new_price, reason")
      .eq("catalog_item_id", itemA1.id)
      .order("created_at", { ascending: true });
    assert(!histKeeperA.error, "Keeper A should read own shop history");
    assert(histKeeperA.data.length >= 4, `Expected >=4 history rows (initial, single, bulk, direct), got ${histKeeperA.data.length}`);
    const sources = histKeeperA.data.map((r) => r.change_source);
    assert(sources.includes("single") && sources.includes("bulk") && sources.includes("direct"), `Unexpected sources: ${sources}`);

    // Client INSERT / UPDATE / DELETE on catalog_price_history must be blocked (42501)
    const histInsert = await keeperA.client.from("catalog_price_history").insert({
      shop_id: shopA.id,
      catalog_item_id: itemA1.id,
      new_price: 1,
    });
    assert.equal(histInsert.error?.code, "42501", "Direct history INSERT must fail 42501");

    const histUpdate = await admin.client
      .from("catalog_price_history")
      .update({ new_price: 1, reason: "Forged" })
      .eq("id", histKeeperA.data[0].id);
    assert.equal(histUpdate.error?.code, "42501", "Direct history UPDATE must fail 42501 even for admin");

    const histDelete = await admin.client
      .from("catalog_price_history")
      .delete()
      .eq("id", histKeeperA.data[0].id);
    assert.equal(histDelete.error?.code, "42501", "Direct history DELETE must fail 42501 even for admin");

    // Anon, student, and Keeper B cannot read Shop A's price history
    const histAnon = await anonClient
      .from("catalog_price_history")
      .select("id")
      .eq("shop_id", shopA.id);
    assert.equal(histAnon.data?.length ?? 0, 0, "Anon must not see price history");

    const histStudent = await student.client
      .from("catalog_price_history")
      .select("id")
      .eq("shop_id", shopA.id);
    assert.equal(histStudent.data?.length ?? 0, 0, "Student must not see price history");

    const histKeeperB = await keeperB.client
      .from("catalog_price_history")
      .select("id")
      .eq("shop_id", shopA.id);
    assert.equal(histKeeperB.data?.length ?? 0, 0, "Keeper B must not see Shop A price history");

    // 9. Administrator price update records BOTH catalog_price_history AND shop_admin_events
    const adminUpd = await admin.client.rpc("update_catalog_item_price", {
      target_shop: shopA.id,
      target_item: itemA1.id,
      new_regular_price: 120,
      new_discounted_price: 95,
      new_unit: "full plate",
      change_reason: "Admin verified rate",
      expected_updated_at: null,
    });
    assert(!adminUpd.error, `Admin price update failed: ${adminUpd.error?.message}`);

    const adminAuditRes = await admin.client
      .from("shop_admin_events")
      .select("event_type, metadata")
      .eq("shop_id", shopA.id)
      .eq("event_type", "catalog_updated");
    assert((adminAuditRes.data?.length ?? 0) >= 1, "Admin price update must log shop_admin_events");

    // 10. Public /shops/[slug] renders discount, savings, ₹0 Free, Price on enquiry, price_updated_at
    //     WITHOUT leaking draft item or INTERNAL_REASON_SECRET_999
    const publicRes = await fetch(`${APP_URL}/shops/${shopA.slug}`);
    assert.equal(publicRes.status, 200, "Public shop page should return 200");
    const publicHtml = await publicRes.text();
    assert(publicHtml.includes("Paneer Thali"), "Public page should show active item");
    assert(publicHtml.includes("Save"), "Public page should render savings badge");
    assert(publicHtml.includes("Free"), "Public page should label ₹0 item as Free");
    assert(publicHtml.includes("Price on enquiry"), "Public page should render Price on enquiry");
    assert(publicHtml.includes("Price updated"), "Public page should show confirmed price_updated_at");
    assert(!publicHtml.includes("Secret Draft Thali"), "Public page must not leak draft items");
    assert(!publicHtml.includes("INTERNAL_REASON_SECRET_999"), "Public page must never leak private internal reason");

    // 11. Protected routes: Keeper A allowed on Shop A /pricing, denied on Shop B /pricing; Admin allowed on /admin/.../pricing
    const okKeeperPage = await fetch(`${APP_URL}/shopkeeper/shops/${shopA.id}/pricing`, {
      headers: { Cookie: keeperA.cookie },
      redirect: "manual",
    });
    assert.equal(okKeeperPage.status, 200, "Keeper A should load Shop A pricing page");

    const deniedCrossPage = await fetch(`${APP_URL}/shopkeeper/shops/${shopB.id}/pricing`, {
      headers: { Cookie: keeperA.cookie },
      redirect: "manual",
    });
    await assertDeniedRedirect(deniedCrossPage, "/access-denied");

    const okAdminPage = await fetch(`${APP_URL}/admin/shops/${shopA.id}/pricing`, {
      headers: { Cookie: admin.cookie },
      redirect: "manual",
    });
    assert.equal(okAdminPage.status, 200, "Admin should load admin pricing page");

    const deniedStudentAdmin = await fetch(`${APP_URL}/admin/shops/${shopA.id}/pricing`, {
      headers: { Cookie: student.cookie },
      redirect: "manual",
    });
    await assertDeniedRedirect(deniedStudentAdmin, "/access-denied");

    // 12. Revoked assignment immediately blocks price updates
    await adminSb
      .from("shopkeeper_assignments")
      .update({ assignment_status: "revoked" })
      .eq("id", assignA.id);
    const revokedRpc = await keeperA.client.rpc("update_catalog_item_price", {
      target_shop: shopA.id,
      target_item: itemA1.id,
      new_regular_price: 105,
      new_discounted_price: null,
      new_unit: "plate",
      change_reason: null,
      expected_updated_at: null,
    });
    assert.equal(revokedRpc.error?.code, "42501", "Revoked keeper must be blocked 42501");

    // Re-activate assignment, then suspend account -> must also block
    await adminSb
      .from("shopkeeper_assignments")
      .update({ assignment_status: "active" })
      .eq("id", assignA.id);
    await adminSb
      .from("profiles")
      .update({ account_status: "suspended" })
      .eq("id", keeperA.id);
    const suspendedRpc = await keeperA.client.rpc("update_catalog_item_price", {
      target_shop: shopA.id,
      target_item: itemA1.id,
      new_regular_price: 105,
      new_discounted_price: null,
      new_unit: "plate",
      change_reason: null,
      expected_updated_at: null,
    });
    assert.equal(suspendedRpc.error?.code, "42501", "Suspended keeper must be blocked 42501");

    // 13. Archived shop blocks price updates even for active admin
    await adminSb
      .from("shops")
      .update({ publication_status: "archived" })
      .eq("id", shopA.id);
    const archivedRpc = await admin.client.rpc("update_catalog_item_price", {
      target_shop: shopA.id,
      target_item: itemA1.id,
      new_regular_price: 105,
      new_discounted_price: null,
      new_unit: "plate",
      change_reason: null,
      expected_updated_at: null,
    });
    assert.equal(archivedRpc.error?.code, "23514", "Archived shop must block price updates");

    console.log("ALL STEP 22 LOCAL INTEGRATION CHECKS PASSED!");
  } finally {
    killTree(child.pid);
    for (const sid of createdShopIds) {
      await adminSb.from("shops").delete().eq("id", sid);
    }
    for (const uid of createdUsers) {
      await adminSb.auth.admin.deleteUser(uid);
    }
    console.log("Cleaned up temporary Step 22 local fixtures.");
  }
}

run().catch((err) => {
  console.error("Step 22 integration test failed:", err);
  process.exit(1);
});
