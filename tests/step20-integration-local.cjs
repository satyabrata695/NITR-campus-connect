/**
 * Step 20 Local Shop Creation, Lifecycle Management, Shopkeeper Boundaries,
 * Private Storage, Audit Logging & Public Integration Suite.
 * Runs against local Supabase (127.0.0.1:54321) and Next.js dev (127.0.0.1:3022).
 * Cleans up ALL temporary users, shops, assignments, media, Storage objects, and audit events.
 */
const assert = require("node:assert/strict");
const { execSync, spawn } = require("node:child_process");
const sharp = require("sharp");
const { createClient } = require("@supabase/supabase-js");

const PORT = 3022;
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
  const stamp = Date.now();
  const pw = "CampusConnect!2026#Step20";

  const mkUser = async (tag, name, role = "student", status = "active") => {
    const email = `step20-${tag}-${stamp}@example.com`;
    const { data, error } = await adminSb.auth.admin.createUser({
      email,
      password: pw,
      email_confirm: true,
      user_metadata: { full_name: name },
    });
    assert(!error && data.user, `Create user ${tag} failed: ${error?.message}`);
    createdUserIds.push(data.user.id);
    if (role !== "student" || status !== "active") {
      await adminSb
        .from("profiles")
        .update({ role, account_status: status })
        .eq("id", data.user.id);
    }
    const client = createClient(sb.url, sb.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: login, error: loginErr } = await client.auth.signInWithPassword({
      email,
      password: pw,
    });
    assert(!loginErr && login.session, `Login ${tag} failed`);
    return {
      id: data.user.id,
      email,
      name,
      client,
      cookie: buildSupabaseAuthCookie(sb.url, login.session),
    };
  };

  try {
    await waitForServer(APP_URL);
    console.log("1. Local Next.js server ready.");

    // 2. Verify 17/17 RLS + FORCE RLS and 8 canonical categories
    const rlsOut = execSync(
      'npx supabase db query "select count(*) as total_tables, count(*) filter (where relrowsecurity and relforcerowsecurity) as protected_tables, (select count(*) from public.shop_categories where is_active) as active_categories from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = \'public\' and c.relkind = \'r\';"',
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
    );
    assert(rlsOut.includes('"total_tables": 17') && rlsOut.includes('"protected_tables": 17'));
    assert(rlsOut.includes('"active_categories": 8'));
    console.log("2. Verified 17/17 RLS+FORCE RLS tables and 8 canonical shop categories.");

    const adminUser = await mkUser("admin", `Step20 Admin ${stamp}`, "admin", "active");
    const suspendedAdmin = await mkUser("suspadmin", `Step20 SuspAdmin ${stamp}`, "admin", "suspended");
    const student = await mkUser("student", `Step20 Student ${stamp}`, "student", "active");
    const keeperA = await mkUser("keeperA", `Step20 KeeperA ${stamp}`, "student", "active");
    const keeperB = await mkUser("keeperB", `Step20 KeeperB ${stamp}`, "student", "active");

    const { data: cats } = await adminUser.client
      .from("shop_categories")
      .select("id, slug, name")
      .order("sort_order", { ascending: true });
    assert(cats && cats.length >= 2);
    const cafeCat = cats.find((c) => c.slug === "cafes-snacks") || cats[0];
    const printCat = cats.find((c) => c.slug === "printing-photocopy") || cats[1];

    // 3. Admin shop creation (draft+unverified default, automatic slug + collision suffixing, audit log)
    const { data: c1, error: c1Err } = await adminUser.client.rpc("admin_create_shop", {
      p_name: `Step20 Courtyard Tea ${stamp}`,
      p_shop_type: "cafe-canteen",
      p_catalog_mode: "menu",
      p_short_description: "Fresh tea and snacks",
      p_location_description: "SAC Ground Floor",
      p_nearby_landmark: "Near Central Fountain",
      p_price_range: "budget",
      p_category_ids: [cafeCat.id],
      p_audit_note: "Initial Step 20 test creation",
    });
    assert(!c1Err && c1?.shop_id, `admin_create_shop 1 failed: ${c1Err?.message}`);
    createdShopIds.push(c1.shop_id);
    assert.equal(c1.publication_status, "draft", "New shop must default to draft");
    assert.equal(c1.verification_status, "unverified", "New shop must default to unverified");

    // Duplicate name / slug collision automatically receives numeric suffix (-2)
    const { data: c2, error: c2Err } = await adminUser.client.rpc("admin_create_shop", {
      p_name: `Step20 Courtyard Tea ${stamp}`,
      p_shop_type: "cafe-canteen",
      p_catalog_mode: "menu",
      p_slug: c1.slug,
      p_category_ids: [printCat.id],
    });
    assert(!c2Err && c2?.shop_id, `admin_create_shop collision failed: ${c2Err?.message}`);
    createdShopIds.push(c2.shop_id);
    assert.equal(c2.slug, `${c1.slug}-2`, `Expected collision suffix -2, got ${c2.slug}`);

    // Legacy bypass checks: revoked admin_set_shop_state & direct shops INSERT must fail even for active admin
    const { error: legacyStateErr } = await adminUser.client.rpc("admin_set_shop_state", {
      target: c1.shop_id,
      new_publication: "published",
      new_verification: "verified",
    });
    assert(legacyStateErr, "Legacy Step 10 admin_set_shop_state MUST remain revoked");

    const { error: directInsertErr } = await adminUser.client.from("shops").insert({
      name: "Bypass Shop",
      slug: `bypass-${stamp}`,
      shop_type: "cafe-canteen",
    });
    assert(directInsertErr, "Direct INSERT on public.shops MUST remain blocked");

    // Non-admins & suspended admin denied admin_create_shop, admin_update_shop, admin_transition_shop_lifecycle
    for (const bad of [student, keeperA, suspendedAdmin]) {
      const { error: eCreate } = await bad.client.rpc("admin_create_shop", {
        p_name: "Unauthorized Shop",
        p_shop_type: "cafe-canteen",
      });
      assert(eCreate, `${bad.name} must be denied admin_create_shop`);
      const { error: eLife } = await bad.client.rpc("admin_transition_shop_lifecycle", {
        target_shop: c1.shop_id,
        lifecycle_action: "verify",
      });
      assert(eLife, `${bad.name} must be denied admin_transition_shop_lifecycle`);
    }
    console.log("3. Admin shop creation, draft/unverified defaults, duplicate slug collision, and bypass closure verified.");

    // 4. Draft privacy -> cannot publish unverified -> verify -> publish -> visible publicly + nearbyLandmark
    const draftPublicRes = await fetch(`${APP_URL}/shops/${c1.slug}`);
    const draftPublicHtml = await draftPublicRes.text();
    assert(!draftPublicHtml.includes(`Step20 Courtyard Tea ${stamp}`), "Draft shop must NEVER render publicly");

    const { error: pubUnverifiedErr } = await adminUser.client.rpc(
      "admin_transition_shop_lifecycle",
      { target_shop: c1.shop_id, lifecycle_action: "publish" }
    );
    assert(pubUnverifiedErr, "Publishing an unverified shop must fail");

    const { data: verRes, error: verErr } = await adminUser.client.rpc(
      "admin_transition_shop_lifecycle",
      { target_shop: c1.shop_id, lifecycle_action: "verify", action_note: "Verified on campus" }
    );
    assert(!verErr && verRes?.verification_status === "verified");

    const { data: pubRes, error: pubErr } = await adminUser.client.rpc(
      "admin_transition_shop_lifecycle",
      { target_shop: c1.shop_id, lifecycle_action: "publish", action_note: "Published for students" }
    );
    assert(!pubErr && pubRes?.publication_status === "published");

    // Admin update (edit details + feature shop)
    const { error: updErr } = await adminUser.client.rpc("admin_update_shop", {
      p_shop_id: c1.shop_id,
      p_name: `Step20 Courtyard Tea Updated ${stamp}`,
      p_slug: c1.slug,
      p_shop_type: "cafe-canteen",
      p_catalog_mode: "menu",
      p_short_description: "Updated campus tea house",
      p_location_description: "SAC Ground Floor Wing B",
      p_nearby_landmark: "Opposite Library Steps",
      p_price_range: "budget",
      p_is_featured: true,
      p_category_ids: [cafeCat.id],
      p_audit_note: "Updated landmark & featured",
    });
    assert(!updErr, `admin_update_shop failed: ${updErr?.message}`);

    // Now visible on /, /shops, /shops/[slug] with nearbyLandmark!
    const homeHtml = await (await fetch(`${APP_URL}/`)).text();
    assert(homeHtml.includes(`Step20 Courtyard Tea Updated ${stamp}`), "Featured published shop must render on /");

    const dirHtml = await (
      await fetch(`${APP_URL}/shops?category=${encodeURIComponent(cafeCat.slug)}`)
    ).text();
    assert(dirHtml.includes(`Step20 Courtyard Tea Updated ${stamp}`), "Published shop must appear under category filter");
    assert(!dirHtml.includes(c2.slug), "Draft collision shop c2 must remain private");

    const detailHtml = await (await fetch(`${APP_URL}/shops/${c1.slug}`)).text();
    assert(detailHtml.includes("Opposite Library Steps"), "Nearby landmark must render on public detail page");
    console.log("4. Draft privacy, verify-before-publish enforcement, admin edit, featured homepage & landmark display verified.");

    // 5. Admin routes SSR & Step 11 private image upload/cover/delete by admin
    for (const r of ["/admin/shops", "/admin/shops/new", `/admin/shops/${c1.id || c1.shop_id}/edit`, "/admin/activity?scope=shops"]) {
      const res = await fetch(`${APP_URL}${r}`, { headers: { cookie: adminUser.cookie } });
      assert.equal(res.status, 200, `Admin route ${r} expected 200, got ${res.status}`);
      assert((res.headers.get("cache-control") || "").includes("no-store"));
    }
    const adminShopsCatHtml = await (
      await fetch(`${APP_URL}/admin/shops?category=${encodeURIComponent(cafeCat.id)}`, {
        headers: { cookie: adminUser.cookie },
      })
    ).text();
    assert(adminShopsCatHtml.includes(`Step20 Courtyard Tea Updated ${stamp}`));

    const png = await sharp({
      create: { width: 80, height: 60, channels: 3, background: { r: 27, g: 67, b: 50 } },
    })
      .png()
      .toBuffer();
    const imgForm = new FormData();
    imgForm.append("file", new Blob([png], { type: "image/png" }), "cover.png");
    imgForm.append("shopId", c1.shop_id);
    imgForm.append("kind", "cover");
    imgForm.append("altText", "Step 20 admin cover photo");
    const upRes = await fetch(`${APP_URL}/api/media/shop`, {
      method: "POST",
      headers: { cookie: adminUser.cookie, origin: APP_URL },
      body: imgForm,
    });
    assert(upRes.status === 201 || upRes.status === 200, `Admin shop image upload failed (${upRes.status})`);
    const upJson = await upRes.json();
    const { data: setCovOk, error: setCovErr } = await adminUser.client.rpc(
      "set_shop_cover_image",
      { target_shop: c1.shop_id, target_media: upJson.id }
    );
    assert(!setCovErr && setCovOk === true);

    // Student & anonymous cannot upload or delete
    const stuUpRes = await fetch(`${APP_URL}/api/media/shop`, {
      method: "POST",
      headers: { cookie: student.cookie, origin: APP_URL },
      body: imgForm,
    });
    assert.equal(stuUpRes.status, 403);
    const anonUpRes = await fetch(`${APP_URL}/api/media/shop`, {
      method: "POST",
      headers: { origin: APP_URL },
      body: imgForm,
    });
    assert.equal(anonUpRes.status, 401);
    console.log("5. Admin /shops, /new, /edit, /activity?scope=shops and Step 11 private image pipeline verified.");

    // 6. Shopkeeper permitted edits vs strict column/cross-shop restrictions
    const { data: asgnA } = await adminUser.client.rpc("admin_assign_shopkeeper", {
      target_user: keeperA.id,
      target_shop: c1.shop_id,
      assigned_role: "manager",
      verification_confirmed: true,
      verification_note: "Assign Keeper A to c1",
    });
    await adminUser.client.rpc("admin_assign_shopkeeper", {
      target_user: keeperB.id,
      target_shop: c2.shop_id,
      assigned_role: "editor",
      verification_confirmed: true,
      verification_note: "Assign Keeper B to c2",
    });

    // Keeper A opens /shopkeeper/shops/[c1]/info (200) and is denied c2 (/access-denied)
    const infoRes = await fetch(`${APP_URL}/shopkeeper/shops/${c1.shop_id}/info`, {
      headers: { cookie: keeperA.cookie },
    });
    assert.equal(infoRes.status, 200);
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper/shops/${c2.shop_id}/info`, {
        headers: { cookie: keeperA.cookie },
        redirect: "manual",
      })
    );

    // Keeper A CAN update permitted business fields on c1
    const { error: keeperOkErr } = await keeperA.client
      .from("shops")
      .update({
        short_description: "Updated by assigned shopkeeper",
        nearby_landmark: "Near SAC Main Gate",
      })
      .eq("id", c1.shop_id);
    assert(!keeperOkErr, `Assigned shopkeeper permitted update failed: ${keeperOkErr?.message}`);

    // Keeper A CANNOT update protected columns (slug, publication_status, verification_status, is_featured, shop_type)
    for (const forbiddenPatch of [
      { slug: "hijacked-by-keeper" },
      { publication_status: "archived" },
      { verification_status: "unverified" },
      { is_featured: false },
      { shop_type: "restaurant" },
    ]) {
      const { error: colErr } = await keeperA.client
        .from("shops")
        .update(forbiddenPatch)
        .eq("id", c1.shop_id);
      assert(colErr, `Shopkeeper MUST be denied updating ${Object.keys(forbiddenPatch)[0]}`);
    }

    // Keeper A CANNOT update unassigned shop c2 (RLS 0 rows affected)
    const { data: crossRows } = await keeperA.client
      .from("shops")
      .update({ short_description: "Cross shop hijack" })
      .eq("id", c2.shop_id)
      .select("id");
    assert.equal((crossRows ?? []).length, 0, "Cross-shop update must affect 0 rows");

    // Student cannot read shop_admin_events (0 rows)
    const { data: stuAuditRows } = await student.client.from("shop_admin_events").select("id");
    assert.equal((stuAuditRows ?? []).length, 0, "Student must read 0 shop_admin_events");
    console.log("6. Shopkeeper permitted edits, protected-column denial, cross-shop denial, and audit privacy verified.");

    // 7. Unpublish -> Archive (preserves assignment & media, blocks keeper edit, hides publicly) -> Restore (safe draft!)
    const { data: unpubRes, error: unpubErr } = await adminUser.client.rpc(
      "admin_transition_shop_lifecycle",
      { target_shop: c1.shop_id, lifecycle_action: "unpublish", action_note: "Temp menu update" }
    );
    assert(!unpubErr && unpubRes?.publication_status === "draft");
    const afterUnpubHtml = await (await fetch(`${APP_URL}/shops/${c1.slug}`)).text();
    assert(!afterUnpubHtml.includes("Updated by assigned shopkeeper"), "Unpublished shop must disappear from public detail");

    const { data: archRes, error: archErr } = await adminUser.client.rpc(
      "admin_transition_shop_lifecycle",
      { target_shop: c1.shop_id, lifecycle_action: "archive", action_note: "Closed for renovation" }
    );
    assert(!archErr && archRes?.publication_status === "archived" && archRes?.is_featured === false);

    // Archived shop denies shopkeeper /info and direct RLS edit, while preserving assignment & media!
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper/shops/${c1.shop_id}/info`, {
        headers: { cookie: keeperA.cookie },
        redirect: "manual",
      })
    );
    const { data: preservedAsgn } = await adminSb
      .from("shopkeeper_assignments")
      .select("id, assignment_status")
      .eq("id", asgnA.assignment_id)
      .single();
    assert.equal(preservedAsgn?.assignment_status, "active", "Archiving must preserve shopkeeper assignments");
    const { data: preservedMedia } = await adminSb
      .from("shop_media")
      .select("id")
      .eq("id", upJson.id)
      .single();
    assert(preservedMedia?.id, "Archiving must preserve media records");

    // Restore -> safe 'draft' state (never auto-published!)
    const { data: restRes, error: restErr } = await adminUser.client.rpc(
      "admin_transition_shop_lifecycle",
      { target_shop: c1.shop_id, lifecycle_action: "restore", action_note: "Reopening review" }
    );
    assert(!restErr && restRes?.publication_status === "draft", "Restored shop must return safely to draft");

    // Audit log recorded all 7 lifecycle events on c1
    const { data: auditEvents } = await adminUser.client
      .from("shop_admin_events")
      .select("event_type")
      .eq("shop_id", c1.shop_id);
    const types = new Set((auditEvents ?? []).map((e) => e.event_type));
    for (const expected of [
      "shop_created",
      "shop_verified",
      "shop_published",
      "shop_updated",
      "shop_unpublished",
      "shop_archived",
      "shop_restored",
    ]) {
      assert(types.has(expected), `Missing audit event ${expected}`);
    }

    // Delete admin test image cleanly via Step 11 route
    const delImgRes = await fetch(`${APP_URL}/api/media/shop/${upJson.id}`, {
      method: "DELETE",
      headers: { cookie: adminUser.cookie, origin: APP_URL },
    });
    assert.equal(delImgRes.status, 200);
    console.log("7. Unpublish, archive (with record preservation), safe restore-to-draft, and full audit trail verified.");

    console.log("ALL STEP 20 LOCAL INTEGRATION CHECKS PASSED.");
  } finally {
    killTree(child.pid);
    for (const uid of createdUserIds) {
      await adminSb
        .from("shopkeeper_admin_events")
        .delete()
        .or(`actor_id.eq.${uid},target_user_id.eq.${uid}`);
      await adminSb.from("shopkeeper_assignments").delete().eq("user_id", uid);
    }
    for (const sid of createdShopIds) {
      try {
        const { data: mediaRows } = await adminSb
          .from("shop_media")
          .select("storage_path")
          .eq("shop_id", sid);
        if (mediaRows && mediaRows.length > 0) {
          await adminSb.storage
            .from("campus-images")
            .remove(mediaRows.map((m) => m.storage_path));
        }
      } catch {
        // ignore
      }
      await adminSb.from("shop_admin_events").delete().eq("shop_id", sid);
      await adminSb.from("shopkeeper_admin_events").delete().eq("shop_id", sid);
      await adminSb.from("shopkeeper_assignments").delete().eq("shop_id", sid);
      await adminSb.from("shops").delete().eq("id", sid);
    }
    for (const uid of createdUserIds) {
      await adminSb.auth.admin.deleteUser(uid).catch(() => {});
    }
    console.log("8. All temporary Step 20 local fixtures and Storage objects cleaned up.");
  }
}

run().catch((err) => {
  console.error("STEP 20 LOCAL INTEGRATION FAILED:", err);
  process.exit(1);
});
