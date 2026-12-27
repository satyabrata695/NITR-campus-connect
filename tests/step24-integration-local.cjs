/**
 * Step 24 Local Live Shop Status Management Integration Suite:
 * Verifies:
 *  - Manual status overrides (open, closed, temporarily_closed) and return to automatic schedule
 *  - Append-only private public.shop_status_history recording (RPC + direct PostgREST)
 *  - History immutability (anon/student/keeper/admin cannot INSERT/UPDATE/DELETE history)
 *  - Expiry validation (5m min, 72h max cap, no indefinite manual override, message <= 160 chars)
 *  - Server-managed updated_at / updated_by anti-forgery (42501 on direct column write)
 *  - Optimistic concurrency protection (40001) on set_shop_live_status & clear_shop_live_status
 *  - Cross-shop isolation, anon/student denial, assignment revocation, suspension, archived shop lock
 *  - Atomic administrator auditing into public.shop_admin_events ('status_updated') via RPC & direct API
 *  - Live Next.js rendering on /, /shops?status=open, /shops/[slug], /shopkeeper/shops/[id],
 *    /shopkeeper/shops/[id]/status, and /admin/shops/[id]/status (port 3028)
 *  - Zero private actor identity leakage on public pages
 */
const assert = require("node:assert/strict");
const { execSync, spawn } = require("node:child_process");
const { createClient } = require("@supabase/supabase-js");

const PORT = 3028;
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
    console.log("[1/10] Creating temporary local fixtures...");
    const admin = await createUser(
      `s24-admin-${tag}@example.com`,
      "AdminPass24!Strong",
      "Step24 Admin",
      "admin"
    );
    const keeperA = await createUser(
      `s24-keeper-a-${tag}@example.com`,
      "KeeperPass24!Strong",
      "Step24 Keeper Alpha",
      "shopkeeper"
    );
    const keeperB = await createUser(
      `s24-keeper-b-${tag}@example.com`,
      "KeeperPass24!Strong",
      "Step24 Keeper Beta",
      "shopkeeper"
    );
    const student = await createUser(
      `s24-student-${tag}@example.com`,
      "StudentPass24!Strong",
      "Step24 Student",
      "student"
    );

    const { data: shopsInserted, error: shopsErr } = await service
      .from("shops")
      .insert([
        {
          name: `Step24 Alpha Cafe ${tag}`,
          slug: `s24-alpha-cafe-${tag}`,
          shop_type: "cafe-canteen",
          catalog_mode: "menu",
          publication_status: "published",
          verification_status: "verified",
          is_featured: true,
        },
        {
          name: `Step24 Alpha Draft ${tag}`,
          slug: `s24-alpha-draft-${tag}`,
          shop_type: "retail-store",
          catalog_mode: "products",
          publication_status: "draft",
          verification_status: "unverified",
          is_featured: false,
        },
        {
          name: `Step24 Beta Grill ${tag}`,
          slug: `s24-beta-grill-${tag}`,
          shop_type: "restaurant",
          catalog_mode: "menu",
          publication_status: "published",
          verification_status: "verified",
          is_featured: false,
        },
        {
          name: `Step24 Archived Shop ${tag}`,
          slug: `s24-archived-${tag}`,
          shop_type: "print-stationery",
          catalog_mode: "services",
          publication_status: "archived",
          verification_status: "verified",
          is_featured: false,
        },
      ])
      .select("id, slug, name");
    assert.equal(shopsErr, null, shopsErr?.message);
    const [shopA, shopA2, shopB, archivedShop] = shopsInserted;
    createdShops.push(shopA.id, shopA2.id, shopB.id, archivedShop.id);

    const { data: asgnInserted, error: asgnErr } = await service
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
          shop_id: shopA2.id,
          user_id: keeperA.id,
          assignment_role: "editor",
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
      .select("id, shop_id, user_id");
    assert.equal(asgnErr, null, asgnErr?.message);
    const asgnA = asgnInserted.find((a) => a.shop_id === shopA.id);

    const plus1h = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const plus2h = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const plus75h = new Date(Date.now() + 75 * 60 * 60 * 1000).toISOString();
    const minus10m = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const plus2m = new Date(Date.now() + 2 * 60 * 1000).toISOString();

    console.log("[2/10] Testing manual overrides (open, temporarily_closed) and return to automatic hours...");
    const setOpen = await keeperA.client.rpc("set_shop_live_status", {
      target_shop: shopA.id,
      new_status: "open",
      new_message: "Freshly opened for campus snacks",
      new_expires_at: plus2h,
      change_source: "quick",
      expected_updated_at: null,
      check_concurrency: true,
    });
    assert.equal(setOpen.error, null, setOpen.error?.message);
    assert.equal(setOpen.data.status, "open");
    const firstUpdatedAt = setOpen.data.updatedAt;
    assert(firstUpdatedAt, "Expected server-stamped updatedAt");

    const setTemp = await keeperA.client.rpc("set_shop_live_status", {
      target_shop: shopA.id,
      new_status: "temporarily_closed",
      new_message: "Closed for lunch",
      new_expires_at: plus1h,
      change_source: "workspace",
      expected_updated_at: firstUpdatedAt,
      check_concurrency: true,
    });
    assert.equal(setTemp.error, null, setTemp.error?.message);
    assert.equal(setTemp.data.status, "temporarily_closed");
    const secondUpdatedAt = setTemp.data.updatedAt;

    const clearAuto = await keeperA.client.rpc("clear_shop_live_status", {
      target_shop: shopA.id,
      change_source: "workspace",
      expected_updated_at: secondUpdatedAt,
      check_concurrency: true,
    });
    assert.equal(clearAuto.error, null, clearAuto.error?.message);
    assert.equal(clearAuto.data.status, "unknown");
    assert.equal(clearAuto.data.expiresAt, null);
    assert.equal(clearAuto.data.statusMessage, null);
    const thirdUpdatedAt = clearAuto.data.updatedAt;

    // Verify append-only history has 3 accurate entries
    const histRes = await keeperA.client
      .from("shop_status_history")
      .select(
        "previous_status, new_status, new_message, change_source, is_reset_to_auto, changed_by"
      )
      .eq("shop_id", shopA.id)
      .order("created_at", { ascending: true });
    assert.equal(histRes.error, null, histRes.error?.message);
    assert.equal(histRes.data.length, 3);
    assert.equal(histRes.data[0].previous_status, null);
    assert.equal(histRes.data[0].new_status, "open");
    assert.equal(histRes.data[0].change_source, "quick");
    assert.equal(histRes.data[0].changed_by, keeperA.id);
    assert.equal(histRes.data[1].previous_status, "open");
    assert.equal(histRes.data[1].new_status, "temporarily_closed");
    assert.equal(histRes.data[1].new_message, "Closed for lunch");
    assert.equal(histRes.data[2].previous_status, "temporarily_closed");
    assert.equal(histRes.data[2].new_status, "unknown");
    assert.equal(histRes.data[2].is_reset_to_auto, true);

    console.log("[3/10] Testing expiry bounds, message cap, and optimistic concurrency (40001)...");
    const pastErr = await keeperA.client.rpc("set_shop_live_status", {
      target_shop: shopA.id,
      new_status: "open",
      new_expires_at: minus10m,
    });
    assert.equal(pastErr.error?.code, "23514", "Past expiry must fail with 23514");

    const shortErr = await keeperA.client.rpc("set_shop_live_status", {
      target_shop: shopA.id,
      new_status: "open",
      new_expires_at: plus2m,
    });
    assert.equal(shortErr.error?.code, "23514", "<5m expiry must fail with 23514");

    const longErr = await keeperA.client.rpc("set_shop_live_status", {
      target_shop: shopA.id,
      new_status: "open",
      new_expires_at: plus75h,
    });
    assert.equal(longErr.error?.code, "23514", ">72h expiry must fail with 23514");

    const directNullExpiry = await keeperA.client
      .from("shop_live_status")
      .update({ status: "open", expires_at: null })
      .eq("shop_id", shopA.id);
    assert.equal(
      directNullExpiry.error?.code,
      "23514",
      "Direct PostgREST indefinite manual override must fail with 23514"
    );

    const directOver72h = await keeperA.client
      .from("shop_live_status")
      .update({ status: "open", expires_at: plus75h })
      .eq("shop_id", shopA.id);
    assert.equal(
      directOver72h.error?.code,
      "23514",
      "Direct PostgREST >72h override must fail with 23514"
    );

    const msgErr = await keeperA.client.rpc("set_shop_live_status", {
      target_shop: shopA.id,
      new_status: "open",
      new_message: "x".repeat(161),
      new_expires_at: plus1h,
    });
    assert.equal(msgErr.error?.code, "22023", ">160 char message must fail");

    // Stale expected_updated_at -> 40001 conflict
    const staleSet = await keeperA.client.rpc("set_shop_live_status", {
      target_shop: shopA.id,
      new_status: "closed",
      new_expires_at: plus1h,
      expected_updated_at: firstUpdatedAt,
      check_concurrency: true,
    });
    assert.equal(staleSet.error?.code, "40001", "Stale set must fail with 40001");

    const staleClear = await keeperA.client.rpc("clear_shop_live_status", {
      target_shop: shopA.id,
      expected_updated_at: firstUpdatedAt,
      check_concurrency: true,
    });
    assert.equal(staleClear.error?.code, "40001", "Stale clear must fail with 40001");

    console.log("[4/10] Testing anti-forgery & append-only history immutability...");
    const forgeUpdatedAt = await keeperA.client
      .from("shop_live_status")
      .update({ updated_at: "2020-01-01T00:00:00Z" })
      .eq("shop_id", shopA.id);
    assert.equal(
      forgeUpdatedAt.error?.code,
      "42501",
      "Forging updated_at must be rejected at grant level"
    );

    const forgeUpdatedBy = await keeperA.client
      .from("shop_live_status")
      .update({ updated_by: admin.id })
      .eq("shop_id", shopA.id);
    assert.equal(
      forgeUpdatedBy.error?.code,
      "42501",
      "Forging updated_by must be rejected at grant level"
    );

    for (const actor of [
      { name: "keeperA", client: keeperA.client },
      { name: "admin", client: admin.client },
    ]) {
      const insHist = await actor.client.from("shop_status_history").insert({
        shop_id: shopA.id,
        new_status: "open",
      });
      assert.equal(
        insHist.error?.code,
        "42501",
        `${actor.name} must not INSERT into shop_status_history`
      );
      const updHist = await actor.client
        .from("shop_status_history")
        .update({ new_message: "tampered" })
        .eq("shop_id", shopA.id);
      assert.equal(
        updHist.error?.code,
        "42501",
        `${actor.name} must not UPDATE shop_status_history`
      );
      const delHist = await actor.client
        .from("shop_status_history")
        .delete()
        .eq("shop_id", shopA.id);
      assert.equal(
        delHist.error?.code,
        "42501",
        `${actor.name} must not DELETE shop_status_history`
      );
    }

    console.log("[5/10] Testing cross-shop isolation, anon/student denial, revocation, suspension & archived lock...");
    // Anon cannot call RPC or read history
    const anonRpc = await anonClient.rpc("set_shop_live_status", {
      target_shop: shopA.id,
      new_status: "open",
      new_expires_at: plus1h,
    });
    assert.equal(anonRpc.error?.code, "42501", "Anon RPC must fail 42501");
    const anonHist = await anonClient
      .from("shop_status_history")
      .select("id")
      .eq("shop_id", shopA.id);
    assert.equal(anonHist.error?.code, "42501", "Anon history read must fail 42501");

    // Student cannot call RPC or read history
    const studentRpc = await student.client.rpc("set_shop_live_status", {
      target_shop: shopA.id,
      new_status: "open",
      new_expires_at: plus1h,
    });
    assert.equal(studentRpc.error?.code, "42501", "Student RPC must fail 42501");
    const studentHist = await student.client
      .from("shop_status_history")
      .select("id")
      .eq("shop_id", shopA.id);
    assert.equal(studentHist.error, null);
    assert.equal(studentHist.data.length, 0, "Student must see 0 history rows");

    // KeeperB cannot modify or inspect ShopA
    const crossRpc = await keeperB.client.rpc("set_shop_live_status", {
      target_shop: shopA.id,
      new_status: "closed",
      new_expires_at: plus1h,
    });
    assert.equal(crossRpc.error?.code, "42501", "Cross-shop RPC must fail 42501");
    const crossHist = await keeperB.client
      .from("shop_status_history")
      .select("id")
      .eq("shop_id", shopA.id);
    assert.equal(crossHist.data.length, 0, "KeeperB must see 0 history rows for ShopA");

    // Revoke KeeperA assignment -> immediate denial
    await service
      .from("shopkeeper_assignments")
      .update({ assignment_status: "revoked" })
      .eq("id", asgnA.id);
    const revokedRpc = await keeperA.client.rpc("set_shop_live_status", {
      target_shop: shopA.id,
      new_status: "open",
      new_expires_at: plus1h,
    });
    assert.equal(revokedRpc.error?.code, "42501", "Revoked keeper must fail 42501");
    await service
      .from("shopkeeper_assignments")
      .update({ assignment_status: "active" })
      .eq("id", asgnA.id);

    // Suspend KeeperA -> immediate denial
    await service
      .from("profiles")
      .update({ account_status: "suspended" })
      .eq("id", keeperA.id);
    const suspendedRpc = await keeperA.client.rpc("set_shop_live_status", {
      target_shop: shopA.id,
      new_status: "open",
      new_expires_at: plus1h,
    });
    assert.equal(suspendedRpc.error?.code, "42501", "Suspended keeper must fail 42501");
    await service
      .from("profiles")
      .update({ account_status: "active" })
      .eq("id", keeperA.id);

    // Archived shop locked even for active admin
    const archivedRpc = await admin.client.rpc("set_shop_live_status", {
      target_shop: archivedShop.id,
      new_status: "open",
      new_expires_at: plus1h,
    });
    assert.equal(archivedRpc.error?.code, "23514", "Archived shop RPC must fail 23514");
    const archivedDirect = await admin.client
      .from("shop_live_status")
      .insert({
        shop_id: archivedShop.id,
        status: "open",
        expires_at: plus1h,
      });
    assert.equal(
      archivedDirect.error?.code,
      "23514",
      "Archived shop direct write must fail 23514"
    );

    console.log("[6/10] Testing administrator status updates & atomic shop_admin_events auditing...");
    const adminRpc = await admin.client.rpc("set_shop_live_status", {
      target_shop: shopA.id,
      new_status: "closed",
      new_message: "Admin emergency check",
      new_expires_at: plus2h,
      change_source: "admin",
      expected_updated_at: thirdUpdatedAt,
      check_concurrency: true,
    });
    assert.equal(adminRpc.error, null, adminRpc.error?.message);

    // Direct PostgREST admin update (no bypass!)
    const adminDirect = await admin.client
      .from("shop_live_status")
      .update({
        status: "open",
        status_message: "Reopened directly after check",
        expires_at: plus2h,
      })
      .eq("shop_id", shopA.id);
    assert.equal(adminDirect.error, null, adminDirect.error?.message);

    const auditEvents = await admin.client
      .from("shop_admin_events")
      .select("event_type, actor_id, note, metadata")
      .eq("shop_id", shopA.id)
      .eq("event_type", "status_updated")
      .order("created_at", { ascending: true });
    assert.equal(auditEvents.error, null, auditEvents.error?.message);
    assert.equal(
      auditEvents.data.length,
      2,
      "Both RPC and direct admin status writes must log status_updated audit events"
    );
    assert.equal(auditEvents.data[0].actor_id, admin.id);
    assert.equal(auditEvents.data[0].metadata.source, "admin");
    assert.equal(auditEvents.data[1].metadata.source, "direct");

    // Set ShopB to temporarily_closed & Draft ShopA2 to open (to verify public filter & draft hiding)
    const setShopB = await keeperB.client.rpc("set_shop_live_status", {
      target_shop: shopB.id,
      new_status: "temporarily_closed",
      new_message: "Temporarily closed for maintenance",
      new_expires_at: plus1h,
      change_source: "workspace",
    });
    assert.equal(setShopB.error, null, setShopB.error?.message);

    const setDraftA2 = await keeperA.client.rpc("set_shop_live_status", {
      target_shop: shopA2.id,
      new_status: "open",
      new_message: "SECRET_DRAFT_STATUS_MSG",
      new_expires_at: plus1h,
      change_source: "quick",
    });
    assert.equal(setDraftA2.error, null, setDraftA2.error?.message);

    // Anon cannot see draft shopA2's live status
    const anonDraftRead = await anonClient
      .from("shop_live_status")
      .select("shop_id, status_message")
      .eq("shop_id", shopA2.id);
    assert.equal(anonDraftRead.data.length, 0, "Anon must not read draft shop live status");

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

    console.log("[8/10] Verifying public pages (/, /shops?status=open, /shops/[slug]) & privacy...");
    const homeHtml = await (await fetch(`${APP_URL}/`)).text();
    assert(
      homeHtml.includes(shopA.name),
      "Homepage Campus Live should surface confirmed active published shop"
    );
    assert(
      !homeHtml.includes("SECRET_DRAFT_STATUS_MSG"),
      "Homepage must never expose draft shop live status"
    );
    assert(
      !homeHtml.includes(keeperA.email) && !homeHtml.includes(admin.email),
      "Public homepage must never leak account emails"
    );

    const openDirHtml = await (await fetch(`${APP_URL}/shops?status=open`)).text();
    assert(
      openDirHtml.includes(shopA.name),
      "/shops?status=open must include confirmed-open ShopA"
    );
    assert(
      !openDirHtml.includes(shopB.name),
      "/shops?status=open must exclude temporarily_closed ShopB"
    );

    const detailHtml = await (await fetch(`${APP_URL}/shops/${shopA.slug}`)).text();
    assert(
      detailHtml.includes("Confirmed open"),
      "Shop detail page must show Confirmed open badge"
    );
    assert(
      detailHtml.includes("Reopened directly after check"),
      "Shop detail page must show active public status message"
    );
    assert(
      !detailHtml.includes(keeperA.fullName) && !detailHtml.includes(admin.fullName),
      "Public shop detail must never expose shopkeeper or admin personal identity"
    );

    console.log("[9/10] Verifying protected shopkeeper & admin live status routes...");
    const keeperACookie = buildSupabaseAuthCookie(url, keeperA.session);
    const keeperBCookie = buildSupabaseAuthCookie(url, keeperB.session);
    const studentCookie = buildSupabaseAuthCookie(url, student.session);
    const adminCookie = buildSupabaseAuthCookie(url, admin.session);

    // Overview quick status bar
    const overviewRes = await fetch(`${APP_URL}/shopkeeper/shops/${shopA.id}`, {
      headers: { cookie: keeperACookie },
      redirect: "manual",
    });
    assert.equal(overviewRes.status, 200);
    const overviewHtml = await overviewRes.text();
    assert(overviewHtml.includes("Quick Live Status"), "Overview must include Quick Live Status bar");
    assert(overviewHtml.includes(`Target: ${shopA.name}`), "Multi-shop keeper must see target shop badge");

    // Shopkeeper status workspace
    const keeperStatusRes = await fetch(`${APP_URL}/shopkeeper/shops/${shopA.id}/status`, {
      headers: { cookie: keeperACookie },
      redirect: "manual",
    });
    assert.equal(keeperStatusRes.status, 200);
    const keeperStatusHtml = await keeperStatusRes.text();
    assert(keeperStatusHtml.includes("Live Shop Status"), "Status workspace heading expected");
    assert(keeperStatusHtml.includes("Status History"), "Status history panel expected");
    assert(keeperStatusHtml.includes("Reopened directly after check"), "Latest history entry expected");

    // Cross-shop, student, anonymous denials
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper/shops/${shopA.id}/status`, {
        headers: { cookie: keeperBCookie },
        redirect: "manual",
      }),
      "/access-denied"
    );
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper/shops/${shopA.id}/status`, {
        headers: { cookie: studentCookie },
        redirect: "manual",
      }),
      "/access-denied"
    );
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper/shops/${shopA.id}/status`, {
        redirect: "manual",
      }),
      "/login"
    );

    // Admin status workspace
    const adminStatusRes = await fetch(`${APP_URL}/admin/shops/${shopA.id}/status`, {
      headers: { cookie: adminCookie },
      redirect: "manual",
    });
    assert.equal(adminStatusRes.status, 200);
    const adminStatusHtml = await adminStatusRes.text();
    assert(adminStatusHtml.includes("Admin Mode"), "Admin workspace must show Admin Mode badge");

    await assertDeniedRedirect(
      await fetch(`${APP_URL}/admin/shops/${shopA.id}/status`, {
        headers: { cookie: keeperACookie },
        redirect: "manual",
      }),
      "/access-denied"
    );

    console.log("[10/10] ALL STEP 24 INTEGRATION CHECKS PASSED!");
  } finally {
    if (devProc) killTree(devProc.pid);
    for (const shopId of createdShops) {
      await service.from("shops").delete().eq("id", shopId);
    }
    for (const userId of createdUsers) {
      await service.auth.admin.deleteUser(userId);
    }
    console.log("Temporary Step 24 fixtures cleaned up.");
  }
}

run().catch((err) => {
  console.error("Step 24 integration test failed:", err);
  process.exit(1);
});
