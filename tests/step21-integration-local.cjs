/**
 * Step 21 Local Catalogue Management Integration Suite:
 * Verifies category/item CRUD, vegan dietary support, non-food dietary rejection,
 * cross-shop category FK block, category-archive trigger (23514), DELETE revocation (42501),
 * private item image Storage lifecycle (POST/PUT/DELETE + cross-shop 403 + draft hiding),
 * admin catalogue audit logging (shop_admin_events), suspension/revocation enforcement,
 * and live public/protected route rendering.
 * Runs against local Supabase (127.0.0.1:54321) and Next.js dev (127.0.0.1:3024).
 */
const assert = require("node:assert/strict");
const { execSync, spawn } = require("node:child_process");
const sharp = require("sharp");
const { createClient } = require("@supabase/supabase-js");

const PORT = 3024;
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

  const createdUserIds = [];
  const createdShopIds = [];
  const storagePathsToClean = [];
  const stamp = Date.now();
  const pwd = `Step21Pass!${stamp}`;

  async function createSignedInUser(label, role) {
    const email = `step21-${label}-${stamp}@example.com`;
    const { data, error } = await adminSb.auth.admin.createUser({
      email,
      password: pwd,
      email_confirm: true,
      user_metadata: { full_name: `Step21 ${label}` },
    });
    assert(!error && data.user, `Failed creating ${label}: ${error?.message}`);
    const userId = data.user.id;
    createdUserIds.push(userId);

    const { error: profErr } = await adminSb
      .from("profiles")
      .update({ role, account_status: "active" })
      .eq("id", userId);
    assert(!profErr, `Failed promoting ${label}: ${profErr?.message}`);

    const client = createClient(sb.url, sb.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const signIn = await client.auth.signInWithPassword({ email, password: pwd });
    assert(!signIn.error && signIn.data.session, `Sign in failed for ${label}`);

    return {
      id: userId,
      email,
      client,
      cookie: buildSupabaseAuthCookie(sb.url, signIn.data.session),
    };
  }

  try {
    await waitForServer(APP_URL);
    console.log("1. Local Next.js server ready on", APP_URL);

    const adminUser = await createSignedInUser("admin", "admin");
    const keeperA = await createSignedInUser("keeper-a", "shopkeeper");
    const keeperB = await createSignedInUser("keeper-b", "shopkeeper");
    const student = await createSignedInUser("student", "student");
    const anonClient = createClient(sb.url, sb.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Create 3 shops: Food Shop A (published+verified), Service Shop B (published+verified), Draft Shop C
    const shopASlug = `step21-food-a-${stamp}`;
    const shopBSlug = `step21-print-b-${stamp}`;
    const shopCSlug = `step21-draft-c-${stamp}`;

    const { data: shops, error: shopErr } = await adminSb
      .from("shops")
      .insert([
        {
          name: "Step21 Campus Canteen A",
          slug: shopASlug,
          shop_type: "restaurant",
          catalog_mode: "menu",
          publication_status: "published",
          verification_status: "verified",
          short_description: "Test food shop for Step 21",
        },
        {
          name: "Step21 Print & Bind B",
          slug: shopBSlug,
          shop_type: "print-stationery",
          catalog_mode: "services",
          publication_status: "published",
          verification_status: "verified",
          short_description: "Test service shop for Step 21",
        },
        {
          name: "Step21 Private Draft C",
          slug: shopCSlug,
          shop_type: "retail-store",
          catalog_mode: "products",
          publication_status: "draft",
          verification_status: "unverified",
          short_description: "Private draft shop",
        },
      ])
      .select("id, slug");
    assert(!shopErr && shops.length === 3, `Create shops failed: ${shopErr?.message}`);
    const shopA = shops.find((s) => s.slug === shopASlug);
    const shopB = shops.find((s) => s.slug === shopBSlug);
    const shopC = shops.find((s) => s.slug === shopCSlug);
    createdShopIds.push(shopA.id, shopB.id, shopC.id);

    // Assign Keeper A -> Shop A & Shop C; Keeper B -> Shop B
    const { error: assignErr } = await adminSb
      .from("shopkeeper_assignments")
      .insert([
        {
          shop_id: shopA.id,
          user_id: keeperA.id,
          assignment_role: "manager",
          assignment_status: "active",
          assigned_by: adminUser.id,
        },
        {
          shop_id: shopC.id,
          user_id: keeperA.id,
          assignment_role: "manager",
          assignment_status: "active",
          assigned_by: adminUser.id,
        },
        {
          shop_id: shopB.id,
          user_id: keeperB.id,
          assignment_role: "manager",
          assignment_status: "active",
          assigned_by: adminUser.id,
        },
      ]);
    assert(!assignErr, `Assignments failed: ${assignErr?.message}`);
    console.log("2. Created fixtures (4 users, 3 shops, assignments)");

    // --- Category CRUD, duplicate check, archive trigger, DELETE revocation ---
    const { data: catSnacks, error: cat1Err } = await keeperA.client
      .from("catalog_categories")
      .insert({ shop_id: shopA.id, name: "Snacks", description: "Evening bites", sort_order: 1 })
      .select("id")
      .single();
    assert(!cat1Err && catSnacks.id, `Create Snacks failed: ${cat1Err?.message}`);

    const { data: catBev, error: cat2Err } = await keeperA.client
      .from("catalog_categories")
      .insert({ shop_id: shopA.id, name: "Beverages", sort_order: 2 })
      .select("id")
      .single();
    assert(!cat2Err && catBev.id, `Create Beverages failed: ${cat2Err?.message}`);

    // Duplicate category name in same shop -> 23505
    const dupCat = await keeperA.client
      .from("catalog_categories")
      .insert({ shop_id: shopA.id, name: "snacks", sort_order: 3 });
    assert.equal(dupCat.error?.code, "23505", "Expected duplicate category 23505");

    // Rename & reorder category
    const { error: renErr } = await keeperA.client
      .from("catalog_categories")
      .update({ name: "Campus Snacks", sort_order: 0 })
      .eq("id", catSnacks.id);
    assert(!renErr, `Rename category failed: ${renErr?.message}`);

    // Direct DELETE on catalog_categories blocked (42501) for shopkeeper AND admin
    const delCatKeeper = await keeperA.client
      .from("catalog_categories")
      .delete()
      .eq("id", catSnacks.id);
    assert.equal(delCatKeeper.error?.code, "42501", "Keeper DELETE category must be blocked");

    const delCatAdmin = await adminUser.client
      .from("catalog_categories")
      .delete()
      .eq("id", catSnacks.id);
    assert.equal(delCatAdmin.error?.code, "42501", "Admin DELETE category must be blocked");

    // Create category on Shop B by Keeper B
    const { data: catPrint, error: catPrintErr } = await keeperB.client
      .from("catalog_categories")
      .insert({ shop_id: shopB.id, name: "Printing", sort_order: 1 })
      .select("id")
      .single();
    assert(!catPrintErr && catPrint.id, `Create Printing category failed: ${catPrintErr?.message}`);

    // --- Items: vegan food, draft, archived, invalid states, cross-shop FK, non-food dietary ---
    const { data: veganItem, error: it1Err } = await keeperA.client
      .from("catalog_items")
      .insert({
        shop_id: shopA.id,
        catalog_category_id: catSnacks.id,
        name: "Oat Milk Cold Coffee",
        description: "Chilled espresso with plant-based oat milk",
        item_type: "food",
        price: 49.5,
        currency: "INR",
        unit: "per glass",
        availability_status: "available",
        dietary_type: "vegan",
        is_featured: true,
        is_active: true,
        is_archived: false,
        sort_order: 1,
      })
      .select("id, price, dietary_type")
      .single();
    assert(!it1Err && veganItem.id, `Create vegan item failed: ${it1Err?.message}`);
    assert.equal(Number(veganItem.price), 49.5);
    assert.equal(veganItem.dietary_type, "vegan");

    // Trigger check: archiving Campus Snacks while active veganItem is inside MUST fail with 23514
    const archCatBlocked = await keeperA.client
      .from("catalog_categories")
      .update({ is_active: false })
      .eq("id", catSnacks.id);
    assert.equal(
      archCatBlocked.error?.code,
      "23514",
      `Expected 23514 blocking archive of category with active items, got ${archCatBlocked.error?.code}`
    );

    // Move veganItem to Beverages (same shop), then archive & restore Campus Snacks
    const { error: moveErr } = await keeperA.client
      .from("catalog_items")
      .update({ catalog_category_id: catBev.id })
      .eq("id", veganItem.id);
    assert(!moveErr, `Move item to Beverages failed: ${moveErr?.message}`);

    const { error: archCatOk } = await keeperA.client
      .from("catalog_categories")
      .update({ is_active: false })
      .eq("id", catSnacks.id);
    assert(!archCatOk, `Archiving empty category should succeed: ${archCatOk?.message}`);

    const { error: restoreCatOk } = await keeperA.client
      .from("catalog_categories")
      .update({ is_active: true })
      .eq("id", catSnacks.id);
    assert(!restoreCatOk, `Restoring archived category should succeed: ${restoreCatOk?.message}`);

    // Cross-shop category FK check (Shop A item -> Shop B category) -> 23503
    const crossCat = await keeperA.client.from("catalog_items").insert({
      shop_id: shopA.id,
      catalog_category_id: catPrint.id,
      name: "Cross Shop Hack",
      item_type: "food",
      price: 10,
      currency: "INR",
    });
    assert.equal(crossCat.error?.code, "23503", "Cross-shop category FK must reject with 23503");

    // Draft item & Archived item on Shop A
    const { data: draftItem, error: draftErr } = await keeperA.client
      .from("catalog_items")
      .insert({
        shop_id: shopA.id,
        catalog_category_id: catSnacks.id,
        name: "Secret Draft Samosa",
        item_type: "food",
        price: 15,
        currency: "INR",
        is_active: false,
        is_archived: false,
      })
      .select("id")
      .single();
    assert(!draftErr && draftItem.id, `Create draft item failed: ${draftErr?.message}`);

    const { data: archivedItem, error: archItErr } = await keeperA.client
      .from("catalog_items")
      .insert({
        shop_id: shopA.id,
        catalog_category_id: catSnacks.id,
        name: "Discontinued Burger",
        item_type: "food",
        price: 75,
        currency: "INR",
        is_active: false,
        is_archived: true,
      })
      .select("id")
      .single();
    assert(!archItErr && archivedItem.id, `Create archived item failed: ${archItErr?.message}`);

    // Invalid (is_active=true, is_archived=true) -> 23514
    const badState = await keeperA.client
      .from("catalog_items")
      .update({ is_active: true, is_archived: true })
      .eq("id", archivedItem.id);
    assert.equal(badState.error?.code, "23514", "active+archived must fail CHECK 23514");

    // Non-food item with dietary_type -> 23514
    const badDiet = await keeperB.client.from("catalog_items").insert({
      shop_id: shopB.id,
      catalog_category_id: catPrint.id,
      name: "Laser Print",
      item_type: "service",
      price: 2,
      currency: "INR",
      dietary_type: "veg",
    });
    assert.equal(badDiet.error?.code, "23514", "Non-food dietary_type must fail CHECK 23514");

    // Direct DELETE on catalog_items blocked (42501)
    const delItemKeeper = await keeperA.client
      .from("catalog_items")
      .delete()
      .eq("id", veganItem.id);
    assert.equal(delItemKeeper.error?.code, "42501", "Keeper DELETE item must be blocked");

    const delItemAdmin = await adminUser.client
      .from("catalog_items")
      .delete()
      .eq("id", veganItem.id);
    assert.equal(delItemAdmin.error?.code, "42501", "Admin DELETE item must be blocked");
    console.log("3. Category/item CRUD, vegan, constraints, trigger, and DELETE blocks verified");

    // --- Authorization & Isolation ---
    const stuInsert = await student.client
      .from("catalog_categories")
      .insert({ shop_id: shopA.id, name: "Student Hack" });
    assert.equal(stuInsert.error?.code, "42501", "Student insert must be blocked");

    const anonInsert = await anonClient
      .from("catalog_items")
      .insert({
        shop_id: shopA.id,
        catalog_category_id: catBev.id,
        name: "Anon Hack",
        item_type: "food",
      });
    assert.equal(anonInsert.error?.code, "42501", "Anon insert must be blocked");

    const crossKeeperInsert = await keeperB.client
      .from("catalog_categories")
      .insert({ shop_id: shopA.id, name: "Cross Keeper Hack" });
    assert.equal(crossKeeperInsert.error?.code, "42501", "Cross-shop keeper insert must be blocked");

    // Cross-shopkeeper cannot see Shop A's draft or archived items
    const { data: keeperBReadsA } = await keeperB.client
      .from("catalog_items")
      .select("id, name")
      .eq("shop_id", shopA.id);
    assert(
      !keeperBReadsA.some((i) => i.id === draftItem.id || i.id === archivedItem.id),
      "Cross-shop keeper must not see draft/archived items of Shop A"
    );

    // Mutating shop_id on catalog_categories / catalog_items must be blocked by column grant (42501)
    const mutateCatShop = await keeperA.client
      .from("catalog_categories")
      .update({ shop_id: shopB.id })
      .eq("id", catSnacks.id);
    assert.equal(mutateCatShop.error?.code, "42501", "Updating category shop_id must be blocked (42501)");

    const mutateItemShop = await adminUser.client
      .from("catalog_items")
      .update({ shop_id: shopB.id })
      .eq("id", veganItem.id);
    assert.equal(mutateItemShop.error?.code, "42501", "Updating item shop_id must be blocked (42501)");

    // Shopkeeper writes on Shop A MUST NOT create admin audit rows
    const { data: shopAAuditRows } = await adminUser.client
      .from("shop_admin_events")
      .select("id")
      .eq("shop_id", shopA.id);
    assert.equal(shopAAuditRows.length, 0, "Shopkeeper mutations must not create admin audit rows");

    // Admin direct DB writes on Shop B AUTOMATICALLY & ATOMICALLY log catalog_updated via DB trigger (no RPC!)
    const { data: adminServiceItem, error: adminItemErr } = await adminUser.client
      .from("catalog_items")
      .insert({
        shop_id: shopB.id,
        catalog_category_id: catPrint.id,
        name: "Draft Spiral Binding",
        item_type: "service",
        price: 35,
        currency: "INR",
        unit: "per copy",
        is_active: false, // keep Shop B publicly empty to test honest public empty state!
        is_archived: false,
      })
      .select("id")
      .single();
    assert(!adminItemErr && adminServiceItem.id, `Admin item insert failed: ${adminItemErr?.message}`);

    const { error: adminUpdErr } = await adminUser.client
      .from("catalog_items")
      .update({ price: 40 })
      .eq("id", adminServiceItem.id);
    assert(!adminUpdErr, `Admin item update failed: ${adminUpdErr?.message}`);

    const { data: auditRows } = await adminUser.client
      .from("shop_admin_events")
      .select("event_type, actor_id, note, metadata")
      .eq("shop_id", shopB.id)
      .eq("event_type", "catalog_updated")
      .order("created_at", { ascending: true });
    assert.equal(auditRows.length, 2, `Expected 2 automatic atomic trigger audit rows, got ${auditRows.length}`);
    assert.equal(auditRows[0].actor_id, adminUser.id);
    assert.equal(auditRows[0].metadata?.action, "item_created");
    assert.equal(auditRows[1].metadata?.action, "item_updated");

    // Suspension & Revocation live enforcement
    await adminSb.from("profiles").update({ account_status: "suspended" }).eq("id", keeperA.id);
    const suspWrite = await keeperA.client
      .from("catalog_categories")
      .insert({ shop_id: shopA.id, name: "Suspended Cat" });
    assert.equal(suspWrite.error?.code, "42501", "Suspended shopkeeper write must be blocked");
    await adminSb.from("profiles").update({ account_status: "active" }).eq("id", keeperA.id);

    await adminSb
      .from("shopkeeper_assignments")
      .update({ assignment_status: "revoked" })
      .eq("shop_id", shopA.id)
      .eq("user_id", keeperA.id);
    const revWrite = await keeperA.client
      .from("catalog_categories")
      .insert({ shop_id: shopA.id, name: "Revoked Cat" });
    assert.equal(revWrite.error?.code, "42501", "Revoked shopkeeper write must be blocked");
    await adminSb
      .from("shopkeeper_assignments")
      .update({ assignment_status: "active" })
      .eq("shop_id", shopA.id)
      .eq("user_id", keeperA.id);
    console.log("4. RLS isolation, admin audit, suspension & revocation enforcement verified");

    // --- Step 11 Private Item Photo Storage Integration ---
    const pngBuf = await sharp({
      create: { width: 120, height: 120, channels: 3, background: { r: 27, g: 67, b: 50 } },
    })
      .png()
      .toBuffer();

    // Upload item photo for active veganItem as Keeper A
    const uploadFd = new FormData();
    uploadFd.set("shopId", shopA.id);
    uploadFd.set("kind", "item");
    uploadFd.set("itemId", veganItem.id);
    uploadFd.set("altText", "Oat Milk Cold Coffee photo");
    uploadFd.set("file", new Blob([pngBuf], { type: "image/png" }), "coffee.png");

    const upRes = await fetch(`${APP_URL}/api/media/shop`, {
      method: "POST",
      headers: { cookie: keeperA.cookie, origin: APP_URL },
      body: uploadFd,
    });
    assert.equal(upRes.status, 201, `Item image upload expected 201, got ${upRes.status}`);
    const upJson = await upRes.json();
    assert(upJson.id, "Missing media id");
    const { data: upRow } = await adminSb
      .from("shop_media")
      .select("id, storage_path")
      .eq("id", upJson.id)
      .single();
    assert(upRow?.storage_path, "Missing storage_path row");
    assert(
      upRow.storage_path.startsWith(`shops/${shopA.id}/items/${veganItem.id}/`) &&
        upRow.storage_path.endsWith(".webp"),
      `Unexpected item storagePath: ${upRow.storage_path}`
    );
    storagePathsToClean.push(upRow.storage_path);

    // Upload item photo for draftItem too and verify anon CANNOT read draft item's media!
    const draftFd = new FormData();
    draftFd.set("shopId", shopA.id);
    draftFd.set("kind", "item");
    draftFd.set("itemId", draftItem.id);
    draftFd.set("altText", "Draft Samosa photo");
    draftFd.set("file", new Blob([pngBuf], { type: "image/png" }), "samosa.png");
    const draftUp = await fetch(`${APP_URL}/api/media/shop`, {
      method: "POST",
      headers: { cookie: keeperA.cookie, origin: APP_URL },
      body: draftFd,
    });
    assert.equal(draftUp.status, 201, `Draft item image upload failed: ${draftUp.status}`);
    const draftUpJson = await draftUp.json();
    const { data: draftUpRow } = await adminSb
      .from("shop_media")
      .select("id, storage_path")
      .eq("id", draftUpJson.id)
      .single();
    if (draftUpRow?.storage_path) storagePathsToClean.push(draftUpRow.storage_path);

    const { data: anonMedia } = await anonClient
      .from("shop_media")
      .select("id, catalog_item_id")
      .eq("shop_id", shopA.id);
    assert(
      anonMedia.some((m) => m.catalog_item_id === veganItem.id),
      "Anon should see active item media row"
    );
    assert(
      !anonMedia.some((m) => m.catalog_item_id === draftItem.id),
      "Anon MUST NOT see draft item media row"
    );

    // Cross-shop Keeper B upload to Shop A item -> 403
    const crossUpFd = new FormData();
    crossUpFd.set("shopId", shopA.id);
    crossUpFd.set("kind", "item");
    crossUpFd.set("itemId", veganItem.id);
    crossUpFd.set("altText", "Unauthorized upload");
    crossUpFd.set("file", new Blob([pngBuf], { type: "image/png" }), "hack.png");
    const crossUpRes = await fetch(`${APP_URL}/api/media/shop`, {
      method: "POST",
      headers: { cookie: keeperB.cookie, origin: APP_URL },
      body: crossUpFd,
    });
    assert.equal(crossUpRes.status, 403, `Cross-shop item upload expected 403, got ${crossUpRes.status}`);

    // Replace active item image (PUT)
    const putFd = new FormData();
    putFd.set("altText", "Updated Oat Milk Cold Coffee");
    putFd.set("file", new Blob([pngBuf], { type: "image/png" }), "coffee2.png");
    const putRes = await fetch(`${APP_URL}/api/media/shop/${upJson.id}`, {
      method: "PUT",
      headers: { cookie: keeperA.cookie, origin: APP_URL },
      body: putFd,
    });
    assert.equal(putRes.status, 200, `Item image replace expected 200, got ${putRes.status}`);
    const { data: putRow } = await adminSb
      .from("shop_media")
      .select("storage_path")
      .eq("id", upJson.id)
      .single();
    if (putRow?.storage_path) storagePathsToClean.push(putRow.storage_path);

    // Delete draft item image (DELETE)
    const delDraftImg = await fetch(`${APP_URL}/api/media/shop/${draftUpJson.id}`, {
      method: "DELETE",
      headers: { cookie: keeperA.cookie, origin: APP_URL },
    });
    assert.equal(delDraftImg.status, 200, `Item image delete expected 200, got ${delDraftImg.status}`);
    console.log("5. Private item image upload/replace/delete, cross-shop 403 & draft hiding verified");

    // --- Live Public & Protected HTTP Route Verification ---
    const pubARes = await fetch(`${APP_URL}/shops/${shopASlug}`);
    assert.equal(pubARes.status, 200, `Public Shop A expected 200, got ${pubARes.status}`);
    const pubAHtml = await pubARes.text();
    assert(pubAHtml.includes("Oat Milk Cold Coffee"), "Public Shop A missing active item");
    assert(pubAHtml.includes("49.50"), "Public Shop A missing INR price 49.50");
    assert(pubAHtml.includes("per glass"), "Public Shop A missing unit");
    assert(pubAHtml.includes("Vegan"), "Public Shop A missing Vegan badge");
    assert(!pubAHtml.includes("Secret Draft Samosa"), "Public Shop A leaked draft item!");
    assert(!pubAHtml.includes("Discontinued Burger"), "Public Shop A leaked archived item!");
    assert(!pubAHtml.includes("Manage categories"), "Public Shop A leaked management UI!");

    // Public Shop B (0 active items, only 1 draft item) -> honest empty state!
    const pubBRes = await fetch(`${APP_URL}/shops/${shopBSlug}`);
    assert.equal(pubBRes.status, 200);
    const pubBHtml = await pubBRes.text();
    assert(
      pubBHtml.includes("Menu or product information has not been added yet."),
      "Public Shop B missing honest empty state message"
    );
    assert(!pubBHtml.includes("Draft Spiral Binding"), "Public Shop B leaked draft item!");

    // Draft Shop C -> Not Found (never exposes draft shop name or data)
    const pubCRes = await fetch(`${APP_URL}/shops/${shopCSlug}`);
    const pubCHtml = await pubCRes.text();
    assert(!pubCHtml.includes("Step21 Private Draft C"), "Draft Shop C leaked to public!");
    assert(
      pubCRes.status === 404 ||
        pubCHtml.includes("Shop Not Found") ||
        pubCHtml.includes("NEXT_HTTP_ERROR_FALLBACK;404"),
      `Draft Shop C expected 404/not-found, got status ${pubCRes.status}`
    );

    // Protected shopkeeper & admin catalogue routes
    const skMenuOk = await fetch(`${APP_URL}/shopkeeper/shops/${shopA.id}/menu`, {
      headers: { cookie: keeperA.cookie },
      redirect: "manual",
    });
    assert.equal(skMenuOk.status, 200);
    const skMenuHtml = await skMenuOk.text();
    assert(skMenuHtml.includes("Menu Management"), "Shopkeeper menu page missing adaptive title");
    assert(skMenuHtml.includes("Oat Milk Cold Coffee"), "Shopkeeper menu page missing item");

    const skMenuCross = await fetch(`${APP_URL}/shopkeeper/shops/${shopA.id}/menu`, {
      headers: { cookie: keeperB.cookie },
      redirect: "manual",
    });
    await assertDeniedRedirect(skMenuCross, "/access-denied");

    const adminMenuOk = await fetch(`${APP_URL}/admin/shops/${shopB.id}/menu`, {
      headers: { cookie: adminUser.cookie },
      redirect: "manual",
    });
    assert.equal(adminMenuOk.status, 200);
    const adminMenuHtml = await adminMenuOk.text();
    assert(
      adminMenuHtml.includes("Service Catalogue Management"),
      "Admin service shop menu missing adaptive title"
    );

    const adminMenuDenied = await fetch(`${APP_URL}/admin/shops/${shopB.id}/menu`, {
      headers: { cookie: keeperA.cookie },
      redirect: "manual",
    });
    await assertDeniedRedirect(adminMenuDenied, "/access-denied");
    console.log("6. Public & protected Step 21 routes verified cleanly!");

    console.log("\nALL STEP 21 LOCAL INTEGRATION CHECKS PASSED!");
  } finally {
    killTree(child.pid);

    // Clean Storage objects first
    if (storagePathsToClean.length > 0) {
      await adminSb.storage.from("campus-images").remove(storagePathsToClean);
    }

    // Clean DB fixtures in strict FK-safe order
    if (createdShopIds.length > 0) {
      await adminSb.from("shop_admin_events").delete().in("shop_id", createdShopIds);
      await adminSb.from("shop_media").delete().in("shop_id", createdShopIds);
      await adminSb.from("catalog_items").delete().in("shop_id", createdShopIds);
      await adminSb.from("catalog_categories").delete().in("shop_id", createdShopIds);
      await adminSb.from("shopkeeper_assignments").delete().in("shop_id", createdShopIds);
      await adminSb.from("shops").delete().in("id", createdShopIds);
    }

    for (const uid of createdUserIds) {
      await adminSb.auth.admin.deleteUser(uid);
    }
    console.log("Cleanup completed.");
  }
}

run().catch((err) => {
  console.error("STEP 21 INTEGRATION FAILED:", err);
  process.exit(1);
});
