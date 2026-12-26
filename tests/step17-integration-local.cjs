/**
 * Step 17 Local Functional, Authorization, and Media Integration Suite
 * Runs against local Supabase (127.0.0.1:54321) and Next.js dev (127.0.0.1:3017).
 * Cleans up all temporary users, shops, assignments, catalogue items, media, and Storage objects.
 */
const assert = require("node:assert/strict");
const { execSync, spawn } = require("node:child_process");
const sharp = require("sharp");
const { createClient } = require("@supabase/supabase-js");

const PORT = 3017;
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
    if (process.platform === "win32") {
      execSync(`taskkill /PID ${pid} /T /F`, { stdio: "ignore" });
    } else {
      process.kill(pid, "SIGKILL");
    }
  } catch {
    // ignore
  }
}

async function assertDeniedRedirect(res, expectedTarget = "/access-denied") {
  if (res.status === 307) {
    assert((res.headers.get("location") || "").includes(expectedTarget));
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

  const admin = createClient(sb.url, sb.serviceRoleKey, {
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
  const stamp = Date.now();
  const pw = "CampusConnect!2026#Test";

  try {
    await waitForServer(APP_URL);
    console.log("1. Local Next.js server ready.");

    const mkUser = async (tag, name, role = "student") => {
      const email = `step17-${tag}-${stamp}@example.com`;
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password: pw,
        email_confirm: true,
        user_metadata: { full_name: name },
      });
      assert(!error && data.user, `Create user ${tag} failed: ${error?.message}`);
      createdUserIds.push(data.user.id);
      if (role !== "student") {
        await admin.from("profiles").update({ role }).eq("id", data.user.id);
      }
      const client = createClient(sb.url, sb.anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: login } = await client.auth.signInWithPassword({
        email,
        password: pw,
      });
      assert(login.session, `Login ${tag} failed`);
      return {
        id: data.user.id,
        email,
        client,
        cookie: buildSupabaseAuthCookie(sb.url, login.session),
      };
    };

    const keeperA = await mkUser("keeperA", "Multi Shop Keeper", "shopkeeper");
    const keeperB = await mkUser("keeperB", "Single Shop Keeper", "shopkeeper");
    const student = await mkUser("student", "Ordinary Student", "student");

    // Seed 4 shops: 1 published+verified with items/hours/announcement, 1 draft empty, 1 other, 1 archived
    const { data: shopPub } = await admin
      .from("shops")
      .insert({
        name: `Step17 SAC Cafe ${stamp}`,
        slug: `step17-sac-cafe-${stamp}`,
        shop_type: "cafe-canteen",
        catalog_mode: "menu",
        publication_status: "published",
        verification_status: "verified",
      })
      .select("id, name, slug")
      .single();
    createdShopIds.push(shopPub.id);

    const { data: shopDraft } = await admin
      .from("shops")
      .insert({
        name: `Step17 Draft Print ${stamp}`,
        slug: `step17-draft-print-${stamp}`,
        shop_type: "print-stationery",
        catalog_mode: "services",
        publication_status: "draft",
        verification_status: "unverified",
      })
      .select("id, name, slug")
      .single();
    createdShopIds.push(shopDraft.id);

    const { data: shopOther } = await admin
      .from("shops")
      .insert({
        name: `Step17 Other Store ${stamp}`,
        slug: `step17-other-store-${stamp}`,
        shop_type: "retail-store",
        catalog_mode: "products",
        publication_status: "published",
        verification_status: "verified",
      })
      .select("id, name, slug")
      .single();
    createdShopIds.push(shopOther.id);

    const { data: shopArchived } = await admin
      .from("shops")
      .insert({
        name: `Step17 Archived ${stamp}`,
        slug: `step17-archived-${stamp}`,
        shop_type: "retail-store",
        catalog_mode: "products",
        publication_status: "archived",
        verification_status: "verified",
      })
      .select("id, name, slug")
      .single();
    createdShopIds.push(shopArchived.id);

    // Seed catalogue category + 2 items (1 available, 1 out_of_stock) + announcement on shopPub
    const { data: cat1 } = await admin
      .from("catalog_categories")
      .insert({ shop_id: shopPub.id, name: "Hot Beverages", sort_order: 0 })
      .select("id")
      .single();
    await admin.from("catalog_items").insert([
      {
        shop_id: shopPub.id,
        catalog_category_id: cat1.id,
        name: "Masala Chai",
        item_type: "food",
        price: 15,
        availability_status: "available",
        sort_order: 0,
      },
      {
        shop_id: shopPub.id,
        catalog_category_id: cat1.id,
        name: "Cold Coffee",
        item_type: "food",
        price: 45,
        availability_status: "out_of_stock",
        sort_order: 1,
      },
    ]);
    await admin.from("shop_announcements").insert({
      shop_id: shopPub.id,
      title: "Evening Snacks Ready",
      content: "Fresh samosas from 5 PM.",
      announcement_type: "notice",
      publication_status: "published",
      starts_at: new Date(Date.now() - 60000).toISOString(),
    });

    // Assign keeperA -> shopPub (manager), shopDraft (editor), shopArchived (manager)
    // Assign keeperB -> shopOther (manager)
    const { data: asgnPub } = await admin
      .from("shopkeeper_assignments")
      .insert({
        user_id: keeperA.id,
        shop_id: shopPub.id,
        assignment_role: "manager",
        assignment_status: "active",
      })
      .select("id")
      .single();
    const { data: asgnDraft } = await admin
      .from("shopkeeper_assignments")
      .insert({
        user_id: keeperA.id,
        shop_id: shopDraft.id,
        assignment_role: "editor",
        assignment_status: "active",
      })
      .select("id")
      .single();
    await admin.from("shopkeeper_assignments").insert([
      {
        user_id: keeperA.id,
        shop_id: shopArchived.id,
        assignment_role: "manager",
        assignment_status: "active",
      },
      {
        user_id: keeperB.id,
        shop_id: shopOther.id,
        assignment_role: "manager",
        assignment_status: "active",
      },
    ]);

    // 2. Dashboard overview, real counts, multi-shop switching, draft shop, single-shop account
    const dashRes = await fetch(`${APP_URL}/shopkeeper`, {
      headers: { cookie: keeperA.cookie },
    });
    assert.equal(dashRes.status, 200);
    assert((dashRes.headers.get("cache-control") || "").includes("no-store"));
    const dashHtml = await dashRes.text();
    assert(dashHtml.includes(shopPub.name), "Primary shop name missing");
    assert(dashHtml.includes(shopDraft.name), "Second assigned shop missing from switcher");
    assert(!dashHtml.includes(shopOther.name), "Unassigned shop must NEVER appear");
    assert(!dashHtml.includes(shopArchived.name), "Archived shop must NEVER appear");
    assert(dashHtml.includes("Masala Chai"), "Catalogue preview item missing");
    assert(dashHtml.includes("Evening Snacks Ready"), "Active announcement missing");
    assert(dashHtml.includes(`/shops/${shopPub.slug}`), "Published+verified shop should have public link");

    // My Shops page
    const myShopsHtml = await (
      await fetch(`${APP_URL}/shopkeeper/shops`, { headers: { cookie: keeperA.cookie } })
    ).text();
    assert(myShopsHtml.includes(shopPub.name));
    assert(myShopsHtml.includes(shopDraft.name));
    assert(!myShopsHtml.includes(shopOther.name));
    assert(!myShopsHtml.includes(shopArchived.name));

    // Switch to draft shop overview -> draft warning, empty catalogue, NO public shop link
    const draftOverviewRes = await fetch(
      `${APP_URL}/shopkeeper/shops/${shopDraft.id}`,
      { headers: { cookie: keeperA.cookie } }
    );
    assert.equal(draftOverviewRes.status, 200);
    const draftHtml = await draftOverviewRes.text();
    assert(draftHtml.includes("Not publicly visible yet"), "Draft visibility explanation missing");
    assert(draftHtml.includes("No catalogue items yet"), "Empty catalogue state missing");
    assert(!draftHtml.includes(`/shops/${shopDraft.slug}`), "Draft shop must not link to public page");

    // Single-shop account (keeperB) sees only shopOther
    const keeperBDashHtml = await (
      await fetch(`${APP_URL}/shopkeeper`, { headers: { cookie: keeperB.cookie } })
    ).text();
    assert(keeperBDashHtml.includes(shopOther.name));
    assert(!keeperBDashHtml.includes(shopPub.name));
    console.log("2. Multi-shop overview, switching, real metrics, draft awareness, and single-shop view verified.");

    // 3. Authorization & cross-shop denial
    const anonDash = await fetch(`${APP_URL}/shopkeeper`, { redirect: "manual" });
    assert.equal(anonDash.status, 307);
    assert((anonDash.headers.get("location") || "").includes("/login"));

    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper`, { headers: { cookie: student.cookie }, redirect: "manual" })
    );
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper/shops/${shopOther.id}`, {
        headers: { cookie: keeperA.cookie },
        redirect: "manual",
      })
    );
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper/shops/not-a-uuid`, {
        headers: { cookie: keeperA.cookie },
        redirect: "manual",
      })
    );
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper/shops/${shopArchived.id}`, {
        headers: { cookie: keeperA.cookie },
        redirect: "manual",
      })
    );
    console.log("3. Anonymous, student, cross-shop, malformed-ID, and archived-shop denial verified.");

    // 4. Existing Step 11 image upload, cover selection, replacement, cross-shop denial, and deletion
    const png1 = await sharp({
      create: { width: 80, height: 60, channels: 3, background: { r: 27, g: 67, b: 50 } },
    })
      .png()
      .toBuffer();
    const png2 = await sharp({
      create: { width: 80, height: 60, channels: 3, background: { r: 194, g: 89, b: 43 } },
    })
      .png()
      .toBuffer();

    const upForm1 = new FormData();
    upForm1.append("file", new Blob([png1], { type: "image/png" }), "gallery1.png");
    upForm1.append("shopId", shopPub.id);
    upForm1.append("kind", "gallery");
    upForm1.append("altText", "Campus cafe storefront");
    const upRes1 = await fetch(`${APP_URL}/api/media/shop`, {
      method: "POST",
      headers: { cookie: keeperA.cookie, origin: APP_URL },
      body: upForm1,
    });
    assert(
      upRes1.status === 201 || upRes1.status === 200,
      `Authorized shop image upload failed (got ${upRes1.status})`
    );
    const upJson1 = await upRes1.json();
    assert(upJson1.id, "Uploaded media ID missing");

    // Set as cover via Step 11 RPC
    const { data: coverOk, error: coverErr } = await keeperA.client.rpc(
      "set_shop_cover_image",
      { target_shop: shopPub.id, target_media: upJson1.id }
    );
    assert(!coverErr && coverOk === true, `Cover selection failed: ${coverErr?.message}`);

    // Replace image via Step 11 PUT
    const repForm = new FormData();
    repForm.append("file", new Blob([png2], { type: "image/png" }), "gallery2.png");
    const repRes = await fetch(`${APP_URL}/api/media/shop/${upJson1.id}`, {
      method: "PUT",
      headers: { cookie: keeperA.cookie, origin: APP_URL },
      body: repForm,
    });
    assert.equal(repRes.status, 200, "Authorized image replacement failed");

    // Cross-shop image denial (keeperB trying to delete keeperA's shop photo)
    const crossDel = await fetch(`${APP_URL}/api/media/shop/${upJson1.id}`, {
      method: "DELETE",
      headers: { cookie: keeperB.cookie, origin: APP_URL },
    });
    assert.equal(crossDel.status, 403, "Cross-shop image deletion must return 403");

    // Media page renders gallery + cover badge
    const mediaHtml = await (
      await fetch(`${APP_URL}/shopkeeper/shops/${shopPub.id}/media`, {
        headers: { cookie: keeperA.cookie },
      })
    ).text();
    assert(mediaHtml.includes("Campus cafe storefront"));
    assert(mediaHtml.includes("Cover photo"));

    // Authorized delete
    const delRes = await fetch(`${APP_URL}/api/media/shop/${upJson1.id}`, {
      method: "DELETE",
      headers: { cookie: keeperA.cookie, origin: APP_URL },
    });
    assert.equal(delRes.status, 200, "Authorized image deletion failed");
    console.log("4. Existing Step 11 upload, cover selection, replacement, cross-shop denial, and deletion verified.");

    // 5. Revocation during active session: revoke shopDraft (shopPub stays usable), then revoke shopPub (/shopkeeper denied)
    await admin
      .from("shopkeeper_assignments")
      .update({ assignment_status: "revoked" })
      .eq("id", asgnDraft.id);

    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper/shops/${shopDraft.id}`, {
        headers: { cookie: keeperA.cookie },
        redirect: "manual",
      })
    );
    const stillOkPub = await fetch(`${APP_URL}/shopkeeper/shops/${shopPub.id}`, {
      headers: { cookie: keeperA.cookie },
    });
    assert.equal(stillOkPub.status, 200, "Other active assignment must stay usable after revoking one shop");

    // Revoke final assignment -> /shopkeeper and media upload immediately denied, /account preserved
    await admin
      .from("shopkeeper_assignments")
      .update({ assignment_status: "revoked" })
      .eq("id", asgnPub.id);

    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper`, {
        headers: { cookie: keeperA.cookie },
        redirect: "manual",
      })
    );
    const revokedUpload = await fetch(`${APP_URL}/api/media/shop`, {
      method: "POST",
      headers: { cookie: keeperA.cookie, origin: APP_URL },
      body: upForm1,
    });
    assert.equal(revokedUpload.status, 403, "Revoked shopkeeper must be denied media upload");

    const accStillOk = await fetch(`${APP_URL}/account`, {
      headers: { cookie: keeperA.cookie },
    });
    assert.equal(accStillOk.status, 200, "Ordinary /account access must remain intact");
    console.log("5. Live session revocation (partial and final) verified.");

    console.log("ALL STEP 17 LOCAL INTEGRATION CHECKS PASSED.");
  } finally {
    killTree(child.pid);
    for (const sid of createdShopIds) {
      try {
        const { data: mediaRows } = await admin
          .from("shop_media")
          .select("storage_path")
          .eq("shop_id", sid);
        if (mediaRows && mediaRows.length > 0) {
          await admin.storage
            .from("campus-images")
            .remove(mediaRows.map((m) => m.storage_path));
        }
      } catch {
        // ignore
      }
      await admin.from("shops").delete().eq("id", sid);
    }
    for (const uid of createdUserIds) {
      await admin.auth.admin.deleteUser(uid).catch(() => {});
    }
    console.log("6. All temporary local fixtures and Storage objects cleaned up.");
  }
}

run().catch((err) => {
  console.error("STEP 17 LOCAL INTEGRATION FAILED:", err);
  process.exit(1);
});
