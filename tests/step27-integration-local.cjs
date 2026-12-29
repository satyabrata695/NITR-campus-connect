/**
 * Step 27 local-only Supabase Realtime WebSocket, RLS, Security, Privacy,
 * Deduplication, Latency & Permission-Revocation Integration Suite.
 *
 * Requires `npx supabase start` in this repository. Refuses non-loopback URLs.
 * Cleans up ALL temporary users, shops, items, announcements, and channels in finally.
 */
const assert = require("node:assert/strict");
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

function subscribePrivateChannel(client, topic, timeoutMs = 8000) {
  const received = [];
  const channel = client.channel(topic, { config: { private: true } });
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ status: "TIMEOUT", channel, received });
      }
    }, timeoutMs);

    channel
      .on("broadcast", { event: "invalidate" }, (msg) => {
        received.push({
          receivedAt: Date.now(),
          payload: msg?.payload ?? msg,
        });
      })
      .subscribe((status) => {
        if (settled) return;
        if (
          status === "SUBSCRIBED" ||
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT"
        ) {
          settled = true;
          clearTimeout(timer);
          resolve({ status, channel, received });
        }
      });
  });
}

async function waitForEvent(received, predicate, timeoutMs = 6000, label = "event") {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const found = received.find(predicate);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error(`Timed out waiting for Realtime ${label}. Received so far: ${JSON.stringify(received)}`);
}

function assertSanitizedEnvelope(payload, expectedDomain) {
  assert(payload && typeof payload === "object", "Payload must be an object");
  const allowed = new Set(["domain", "emittedAt", "eventId", "id", "seq", "shopId"]);
  const keys = Object.keys(payload).sort();
  const unexpected = keys.filter((k) => !allowed.has(k));
  assert.deepEqual(
    unexpected,
    [],
    `Unexpected keys in broadcast payload (possible data leak): ${unexpected.join(", ")}`
  );
  assert.equal(payload.domain, expectedDomain);
  assert.equal(typeof payload.eventId, "string");
  assert.equal(typeof payload.seq, "number");
  assert.equal(typeof payload.emittedAt, "string");
}

async function run() {
  const { url, anonKey, serviceKey } = getLocalEnv();
  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const anon = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 7)}`;
  const users = [];
  const shops = [];
  const clientsToClose = [anon];
  const latenciesMs = [];

  async function makeUser(label, role = "student") {
    const email = `step27-${label}-${suffix}@example.test`;
    const password = `S27!${suffix}Aa9`;
    const { data, error } = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `Step 27 ${label}` },
    });
    assert.equal(error, null, `Create ${label}: ${error?.message}`);
    const id = data.user.id;
    users.push(id);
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
    const signed = await client.auth.signInWithPassword({ email, password });
    assert.equal(signed.error, null, `Sign in ${label}`);
    await client.realtime.setAuth(signed.data.session.access_token);
    clientsToClose.push(client);
    return { id, client, token: signed.data.session.access_token };
  }

  try {
    console.log("[1/8] Auditing 21 public tables, realtime.messages RLS & empty publication...");
    const unprotected = queryLocalDb(
      "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and (not c.relrowsecurity or not c.relforcerowsecurity)"
    );
    assert.equal(Number(unprotected), 0, "All 21 public tables must keep RLS + FORCE RLS");

    const pubTables = queryLocalDb(
      "select count(*) from pg_publication_tables where pubname = 'supabase_realtime'"
    );
    assert.equal(Number(pubTables), 0, "No raw public tables should be exposed in supabase_realtime publication");

    const msgRls = queryLocalDb(
      "select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'realtime' and c.relname = 'messages'"
    );
    assert.equal(msgRls, "t", "realtime.messages must have RLS enabled");

    const insertPolicies = queryLocalDb(
      "select count(*) from pg_policies where schemaname = 'realtime' and tablename = 'messages' and cmd in ('INSERT','ALL')"
    );
    assert.equal(Number(insertPolicies), 0, "Zero client INSERT policies permitted on realtime.messages");

    const selectPolicies = queryLocalDb(
      "select count(*) from pg_policies where schemaname = 'realtime' and tablename = 'messages' and cmd = 'SELECT' and policyname like 'campus_rt_%'"
    );
    assert.equal(Number(selectPolicies), 4, "Expected all 4 scoped SELECT policies on realtime.messages");

    console.log("[2/8] Creating test fixtures (Admin, Shopkeeper A, Shopkeeper B, Student, 3 Shops)...");
    const admin = await makeUser("admin", "admin");
    const keeperA = await makeUser("keeper-a", "shopkeeper");
    const keeperB = await makeUser("keeper-b", "shopkeeper");
    const student = await makeUser("student", "student");

    const { data: shopRows, error: shopErr } = await service
      .from("shops")
      .insert([
        {
          name: `S27 Public Shop A ${suffix}`,
          slug: `s27-a-${suffix}`,
          shop_type: "cafe-canteen",
          catalog_mode: "menu",
          publication_status: "published",
          verification_status: "verified",
        },
        {
          name: `S27 Public Shop B ${suffix}`,
          slug: `s27-b-${suffix}`,
          shop_type: "retail-store",
          catalog_mode: "products",
          publication_status: "published",
          verification_status: "verified",
        },
        {
          name: `S27 Draft Shop ${suffix}`,
          slug: `s27-draft-${suffix}`,
          shop_type: "cafe-canteen",
          catalog_mode: "menu",
          publication_status: "draft",
          verification_status: "unverified",
        },
      ])
      .select("id, slug");
    assert.equal(shopErr, null, shopErr?.message);
    const shopA = shopRows[0];
    const shopB = shopRows[1];
    const shopDraft = shopRows[2];
    shops.push(shopA.id, shopB.id, shopDraft.id);

    await service.from("shopkeeper_assignments").insert([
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
    ]);

    const { data: catA } = await service
      .from("catalog_categories")
      .insert({ shop_id: shopA.id, name: "Beverages", is_active: true })
      .select("id")
      .single();

    const { data: itemsA } = await service
      .from("catalog_items")
      .insert([
        {
          shop_id: shopA.id,
          catalog_category_id: catA.id,
          name: "Filter Coffee",
          item_type: "food",
          price: 40,
          currency: "INR",
          availability_status: "available",
          is_active: true,
          is_archived: false,
        },
        {
          shop_id: shopA.id,
          catalog_category_id: catA.id,
          name: "Cold Brew",
          item_type: "food",
          price: 80,
          currency: "INR",
          availability_status: "available",
          is_active: true,
          is_archived: false,
        },
      ])
      .select("id, name");
    const coffee = itemsA[0];
    const coldBrew = itemsA[1];

    console.log("[3/8] Verifying private Realtime channel RLS authorization & cross-shop isolation...");
    // Allowed joins
    const anonCampus = await subscribePrivateChannel(anon, "public:campus");
    assert.equal(anonCampus.status, "SUBSCRIBED", "Anon must join public:campus");

    const anonShopA = await subscribePrivateChannel(anon, `public:shop:${shopA.id}`);
    assert.equal(anonShopA.status, "SUBSCRIBED", "Anon must join published public:shop:<shopA>");

    const keeperAShopSub = await subscribePrivateChannel(keeperA.client, `manage:shop:${shopA.id}`);
    assert.equal(keeperAShopSub.status, "SUBSCRIBED", "Keeper A must join manage:shop:<shopA>");

    const keeperAUserSub = await subscribePrivateChannel(keeperA.client, `manage:user:${keeperA.id}`);
    assert.equal(keeperAUserSub.status, "SUBSCRIBED", "Keeper A must join own manage:user");

    const keeperBUserSub = await subscribePrivateChannel(keeperB.client, `manage:user:${keeperB.id}`);
    assert.equal(keeperBUserSub.status, "SUBSCRIBED", "Keeper B must join own manage:user");

    const adminGlobalSub = await subscribePrivateChannel(admin.client, "manage:admin");
    assert.equal(adminGlobalSub.status, "SUBSCRIBED", "Admin must join manage:admin");

    // Denied joins (strict isolation)
    const anonDraftShop = await subscribePrivateChannel(anon, `public:shop:${shopDraft.id}`);
    assert.notEqual(anonDraftShop.status, "SUBSCRIBED", "Anon must be DENIED on draft shop topic");
    await anon.removeChannel(anonDraftShop.channel);

    const anonManageA = await subscribePrivateChannel(anon, `manage:shop:${shopA.id}`);
    assert.notEqual(anonManageA.status, "SUBSCRIBED", "Anon must be DENIED on manage:shop");
    await anon.removeChannel(anonManageA.channel);

    const studentManageA = await subscribePrivateChannel(student.client, `manage:shop:${shopA.id}`);
    assert.notEqual(studentManageA.status, "SUBSCRIBED", "Student must be DENIED on manage:shop");
    await student.client.removeChannel(studentManageA.channel);

    const keeperBCrossShop = await subscribePrivateChannel(keeperB.client, `manage:shop:${shopA.id}`);
    assert.notEqual(keeperBCrossShop.status, "SUBSCRIBED", "Keeper B must be DENIED on Shop A topic");
    await keeperB.client.removeChannel(keeperBCrossShop.channel);

    const keeperAAdmin = await subscribePrivateChannel(keeperA.client, "manage:admin");
    assert.notEqual(keeperAAdmin.status, "SUBSCRIBED", "Shopkeeper must be DENIED on manage:admin");
    await keeperA.client.removeChannel(keeperAAdmin.channel);

    const keeperBOtherUser = await subscribePrivateChannel(keeperB.client, `manage:user:${keeperA.id}`);
    assert.notEqual(keeperBOtherUser.status, "SUBSCRIBED", "User must be DENIED on another user's manage:user topic");
    await keeperB.client.removeChannel(keeperBOtherUser.channel);

    console.log("[4/8] Testing client broadcast spoof prevention (INSERT denied on realtime.messages)...");
    const countBeforeSpoof = anonShopA.received.length;
    await anonShopA.channel.send({
      type: "broadcast",
      event: "invalidate",
      payload: {
        eventId: "99999999-9999-4999-8999-999999999999",
        seq: 999999,
        domain: "live_status",
        shopId: shopA.id,
        emittedAt: new Date().toISOString(),
      },
    });
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(
      anonShopA.received.length,
      countBeforeSpoof,
      "Client-sent broadcast must NOT be delivered (INSERT denied by RLS)"
    );

    console.log("[5/8] Testing live status, bulk price deduplication, availability & latency...");
    const t0 = Date.now();
    const statusRes = await keeperA.client.rpc("set_shop_live_status", {
      target_shop: shopA.id,
      new_status: "open",
      new_message: "Fresh filter coffee brewing now",
      new_expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    });
    assert.equal(statusRes.error, null, statusRes.error?.message);

    const liveEvt = await waitForEvent(
      anonShopA.received,
      (e) => e.payload?.domain === "live_status",
      6000,
      "live_status on public:shop"
    );
    latenciesMs.push(liveEvt.receivedAt - t0);
    assertSanitizedEnvelope(liveEvt.payload, "live_status");
    assert.equal(liveEvt.payload.shopId, shopA.id);

    const campusLiveEvt = await waitForEvent(
      anonCampus.received,
      (e) => e.payload?.domain === "live_status" && e.payload?.shopId === shopA.id,
      6000,
      "live_status on public:campus"
    );
    assertSanitizedEnvelope(campusLiveEvt.payload, "live_status");

    // Bulk price update across 2 items -> transaction dedupe must emit EXACTLY ONE pricing signal!
    const pricingBefore = anonShopA.received.filter((e) => e.payload?.domain === "pricing").length;
    const tPrice = Date.now();
    const bulkRes = await keeperA.client.rpc("bulk_update_catalog_prices", {
      target_shop: shopA.id,
      operation: "increase_fixed",
      amount: 5,
      target_items: [{ item_id: coffee.id }, { item_id: coldBrew.id }],
      change_reason: "Confidential internal supplier adjustment",
    });
    assert.equal(bulkRes.error, null, bulkRes.error?.message);

    const priceEvt = await waitForEvent(
      anonShopA.received,
      (e) => e.payload?.domain === "pricing",
      6000,
      "pricing on public:shop"
    );
    latenciesMs.push(priceEvt.receivedAt - tPrice);
    assertSanitizedEnvelope(priceEvt.payload, "pricing");
    await new Promise((r) => setTimeout(r, 400));
    const pricingAfter = anonShopA.received.filter((e) => e.payload?.domain === "pricing").length;
    assert.equal(
      pricingAfter - pricingBefore,
      1,
      "Bulk price update must emit exactly 1 deduplicated pricing invalidation per transaction"
    );

    // Availability update
    const tAvail = Date.now();
    const availRes = await keeperA.client.rpc("update_catalog_item_availability", {
      target_shop: shopA.id,
      target_item: coffee.id,
      new_status: "out_of_stock",
      new_message: "Sold out until evening",
      new_expected_restock_at: null,
    });
    assert.equal(availRes.error, null, availRes.error?.message);
    const availEvt = await waitForEvent(
      anonShopA.received,
      (e) => e.payload?.domain === "availability",
      6000,
      "availability on public:shop"
    );
    latenciesMs.push(availEvt.receivedAt - tAvail);
    assertSanitizedEnvelope(availEvt.payload, "availability");

    console.log("[6/8] Testing announcement privacy (drafts silent publicly; publish & moderation emit sanitized)...");
    const pubAnnBefore = anonShopA.received.filter((e) => e.payload?.domain === "announcements").length;
    const draftAnn = await keeperA.client.rpc("save_shop_announcement", {
      target_shop: shopA.id,
      p_title: "Secret Draft Promo",
      p_content: "Must never leak to public Realtime",
      p_announcement_type: "notice",
      p_category: "general",
      p_publication_status: "draft",
    });
    assert.equal(draftAnn.error, null, draftAnn.error?.message);

    // Management channel DOES receive draft invalidation
    await waitForEvent(
      keeperAShopSub.received,
      (e) => e.payload?.domain === "announcements",
      6000,
      "draft announcement on manage:shop"
    );
    await new Promise((r) => setTimeout(r, 400));
    const pubAnnAfterDraft = anonShopA.received.filter((e) => e.payload?.domain === "announcements").length;
    assert.equal(
      pubAnnAfterDraft,
      pubAnnBefore,
      "Draft announcement must NEVER emit to public Realtime channels"
    );

    // Publish -> public receives sanitized invalidation
    const tPub = Date.now();
    const pubTransition = await keeperA.client.rpc("transition_shop_announcement", {
      target_shop: shopA.id,
      announcement_id: draftAnn.data.id,
      transition_action: "publish",
    });
    assert.equal(pubTransition.error, null, pubTransition.error?.message);
    const pubAnnEvt = await waitForEvent(
      anonShopA.received,
      (e) => e.payload?.domain === "announcements",
      6000,
      "published announcement on public:shop"
    );
    latenciesMs.push(pubAnnEvt.receivedAt - tPub);
    assertSanitizedEnvelope(pubAnnEvt.payload, "announcements");

    // Admin moderation with private note -> public receives sanitized invalidation (ZERO note leaked)
    const annCountBeforeMod = anonShopA.received.filter((e) => e.payload?.domain === "announcements").length;
    const modRes = await admin.client.rpc("transition_shop_announcement", {
      target_shop: shopA.id,
      announcement_id: draftAnn.data.id,
      transition_action: "moderate_unpublish",
      moderation_note: "TOP SECRET PRIVATE MODERATION NOTE",
    });
    assert.equal(modRes.error, null, modRes.error?.message);
    const modEvt = await waitForEvent(
      anonShopA.received,
      (e) =>
        e.payload?.domain === "announcements" &&
        e.payload.seq > pubAnnEvt.payload.seq,
      6000,
      "moderated announcement invalidation on public:shop"
    );
    assertSanitizedEnvelope(modEvt.payload, "announcements");
    assert(!JSON.stringify(modEvt.payload).includes("TOP SECRET"));
    assert(anonShopA.received.filter((e) => e.payload?.domain === "announcements").length > annCountBeforeMod);

    console.log("[7/8] Testing shop unpublication & live permission revocation / account suspension...");
    // Admin unpublishes Shop A -> open public visitor receives shop_lifecycle invalidation
    const unpubRes = await admin.client.rpc("admin_transition_shop_lifecycle", {
      target_shop: shopA.id,
      lifecycle_action: "unpublish",
      action_note: "Step 27 lifecycle test",
    });
    assert.equal(unpubRes.error, null, unpubRes.error?.message);
    const lifecycleEvt = await waitForEvent(
      anonShopA.received,
      (e) => e.payload?.domain === "shop_lifecycle",
      6000,
      "shop_lifecycle on unpublish"
    );
    assertSanitizedEnvelope(lifecycleEvt.payload, "shop_lifecycle");

    // New anon join on now-unpublished Shop A must be DENIED by RLS!
    await anon.removeChannel(anonShopA.channel);
    const rejoinUnpub = await subscribePrivateChannel(anon, `public:shop:${shopA.id}`);
    assert.notEqual(rejoinUnpub.status, "SUBSCRIBED", "New anon join on unpublished shop must be denied");
    await anon.removeChannel(rejoinUnpub.channel);

    // Revoke Shopkeeper A assignment -> keeperA receives permissions signal & loses manage:shop access
    await service
      .from("shopkeeper_assignments")
      .update({ assignment_status: "revoked" })
      .eq("shop_id", shopA.id)
      .eq("user_id", keeperA.id);
    const revEvt = await waitForEvent(
      keeperAUserSub.received,
      (e) => e.payload?.domain === "permissions",
      6000,
      "permissions on keeperA revocation"
    );
    assertSanitizedEnvelope(revEvt.payload, "permissions");

    await keeperA.client.removeChannel(keeperAShopSub.channel);
    const rejoinRevoked = await subscribePrivateChannel(keeperA.client, `manage:shop:${shopA.id}`);
    assert.notEqual(rejoinRevoked.status, "SUBSCRIBED", "Revoked shopkeeper must be DENIED on manage:shop");
    await keeperA.client.removeChannel(rejoinRevoked.channel);

    // Suspend Shopkeeper B -> keeperB receives permissions signal & loses manage:shop access
    await service
      .from("profiles")
      .update({ account_status: "suspended" })
      .eq("id", keeperB.id);
    const suspEvt = await waitForEvent(
      keeperBUserSub.received,
      (e) => e.payload?.domain === "permissions",
      6000,
      "permissions on keeperB suspension"
    );
    assertSanitizedEnvelope(suspEvt.payload, "permissions");

    const rejoinSuspended = await subscribePrivateChannel(keeperB.client, `manage:shop:${shopB.id}`);
    assert.notEqual(rejoinSuspended.status, "SUBSCRIBED", "Suspended shopkeeper must be DENIED on manage:shop");
    await keeperB.client.removeChannel(rejoinSuspended.channel);

    console.log("[8/8] Verifying latency metrics...");
    const avgMs = Math.round(
      latenciesMs.reduce((a, b) => a + b, 0) / latenciesMs.length
    );
    const maxMs = Math.max(...latenciesMs);
    console.log(
      `PASS: Step 27 local Realtime integration suite passed! Measured DB->WebSocket invalidation latency: samples=[${latenciesMs.join(
        "ms, "
      )}ms], avg=${avgMs}ms, max=${maxMs}ms.`
    );
  } finally {
    for (const c of clientsToClose) {
      try {
        await c.removeAllChannels();
      } catch {}
    }
    for (const sid of shops.reverse()) {
      try {
        await service.from("shops").delete().eq("id", sid);
      } catch {}
    }
    for (const uid of users.reverse()) {
      try {
        await service.auth.admin.deleteUser(uid);
      } catch {}
    }
  }
}

run().catch((err) => {
  console.error("Step 27 local integration suite failed:", err?.message ?? err);
  process.exitCode = 1;
});
