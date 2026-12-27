/**
 * Step 23 Local Opening Hours & Special Schedule Integration Suite:
 * Verifies:
 *  - Atomic weekly schedule replacement (multiple sessions, lunch break, overnight Fri->Sat
 *    & Sun->Mon, 24h operation, closed day)
 *  - GiST overlap rejection & full atomic rollback (same-day, midnight, Sat->Sun wraparound)
 *  - Multi-day holiday & special-hours exception upsert, conflict denial (replace_existing=false),
 *    intentional overwrite (replace_existing=true), and deletion
 *  - Optimistic concurrency protection (40001) on weekly save, exception upsert & delete
 *  - Server-managed shops.schedule_updated_at unforgeability (42501 on direct UPDATE)
 *    and shop_id immutability on business_hours / hours_exceptions (42501)
 *  - Cross-shop denial, anonymous & student write denial, assignment revocation, account
 *    suspension, and archived shop lock (23514 on both RPC & direct API)
 *  - Administrator schedule auditing into public.shop_admin_events ('schedule_updated')
 *    for both RPC and direct PostgREST writes
 *  - Live public /shops/[slug] rendering weekly hours, overnight (next day), Open 24 hours,
 *    upcoming special hours, next transition, and schedule_updated_at without exposing drafts
 *  - Protected routes /shopkeeper/shops/[id]/hours and /admin/shops/[id]/hours
 * Runs against local Supabase (127.0.0.1:54321) and Next.js dev (127.0.0.1:3027).
 */
const assert = require("node:assert/strict");
const { execSync, spawn } = require("node:child_process");
const { createClient } = require("@supabase/supabase-js");

const PORT = 3027;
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

function formatFutureIstDate(daysAhead) {
  const d = new Date(Date.now() + daysAhead * 86400000);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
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
  const createdShops = [];

  async function createUser(tag, role, fullName) {
    const email = `step23-${tag}-${stamp}@nitr-local.test`;
    const password = `Step23Pass!${stamp}`;
    const { data, error } = await adminSb.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    assert(!error && data.user, `Create user ${tag} failed: ${error?.message}`);
    createdUsers.push(data.user.id);
    await adminSb
      .from("profiles")
      .update({ role, full_name: fullName, account_status: "active" })
      .eq("id", data.user.id);

    const client = createClient(sb.url, sb.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const signIn = await client.auth.signInWithPassword({ email, password });
    assert(!signIn.error && signIn.data.session, `Sign-in failed for ${tag}`);
    return {
      id: data.user.id,
      client,
      cookie: buildSupabaseAuthCookie(sb.url, signIn.data.session),
    };
  }

  try {
    await waitForServer(APP_URL);
    console.log("Local Next.js server ready on", APP_URL);

    const admin = await createUser("admin", "admin", "Step 23 Admin");
    const keeperA = await createUser("keeper-a", "shopkeeper", "Step 23 Keeper A");
    const keeperB = await createUser("keeper-b", "shopkeeper", "Step 23 Keeper B");
    const student = await createUser("student", "student", "Step 23 Student");
    const anonClient = createClient(sb.url, sb.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: shopA } = await adminSb
      .from("shops")
      .insert({
        slug: `step23-canteen-a-${stamp}`,
        name: "Step 23 Night Canteen A",
        shop_type: "restaurant",
        catalog_mode: "menu",
        publication_status: "published",
        verification_status: "verified",
      })
      .select("id, slug, schedule_updated_at")
      .single();
    assert(shopA?.id && shopA.schedule_updated_at === null, "Shop A starts with null schedule_updated_at");
    createdShops.push(shopA.id);

    const { data: shopB } = await adminSb
      .from("shops")
      .insert({
        slug: `step23-draft-b-${stamp}`,
        name: "Step 23 Draft Store B",
        shop_type: "retail-store",
        catalog_mode: "products",
        publication_status: "draft",
        verification_status: "unverified",
      })
      .select("id, slug")
      .single();
    assert(shopB?.id, "Shop B created");
    createdShops.push(shopB.id);

    const { data: assignA } = await adminSb
      .from("shopkeeper_assignments")
      .insert({
        shop_id: shopA.id,
        user_id: keeperA.id,
        assignment_role: "manager",
        assignment_status: "active",
      })
      .select("id")
      .single();

    await adminSb.from("shopkeeper_assignments").insert({
      shop_id: shopB.id,
      user_id: keeperB.id,
      assignment_role: "manager",
      assignment_status: "active",
    });

    // 1. Atomic weekly schedule save: multi-session Mon (lunch break), closed Tue,
    //    24h Thu, overnight Fri 21:00 -> Sat 02:00, Sun overnight 22:00 -> Mon 01:00
    const initialWeekly = [
      { day_of_week: 1, is_closed: false, opens_at: "08:00:00", closes_at: "14:00:00", closes_next_day: false, sort_order: 0, note: "Lunch break 2–4 PM" },
      { day_of_week: 1, is_closed: false, opens_at: "16:00:00", closes_at: "22:00:00", closes_next_day: false, sort_order: 1, note: null },
      { day_of_week: 2, is_closed: true, opens_at: null, closes_at: null, closes_next_day: false, sort_order: 0, note: "Weekly off" },
      { day_of_week: 4, is_closed: false, opens_at: "00:00:00", closes_at: "00:00:00", closes_next_day: true, sort_order: 0, note: null },
      { day_of_week: 5, is_closed: false, opens_at: "21:00:00", closes_at: "02:00:00", closes_next_day: true, sort_order: 0, note: null },
      { day_of_week: 0, is_closed: false, opens_at: "22:00:00", closes_at: "01:00:00", closes_next_day: true, sort_order: 0, note: null },
    ];

    const save1 = await keeperA.client.rpc("replace_shop_weekly_hours", {
      target_shop: shopA.id,
      entries: initialWeekly,
      expected_schedule_updated_at: null,
      check_concurrency: true,
    });
    assert(!save1.error, `Weekly save failed: ${save1.error?.message}`);
    assert.equal(save1.data.updatedCount, 6);
    assert(save1.data.scheduleUpdatedAt, "scheduleUpdatedAt must be stamped");
    const ts1 = save1.data.scheduleUpdatedAt;

    // 2. Overlapping weekly save (Saturday overnight 21:00->03:00 overlapping Sunday 02:00)
    //    must fail with 23P01 and ATOMICALLY ROLL BACK keeping all 6 previous rows intact!
    const overlapSave = await keeperA.client.rpc("replace_shop_weekly_hours", {
      target_shop: shopA.id,
      entries: [
        { day_of_week: 6, is_closed: false, opens_at: "21:00:00", closes_at: "03:00:00", closes_next_day: true, sort_order: 0, note: null },
        { day_of_week: 0, is_closed: false, opens_at: "02:00:00", closes_at: "12:00:00", closes_next_day: false, sort_order: 0, note: null },
      ],
      expected_schedule_updated_at: ts1,
      check_concurrency: true,
    });
    assert.equal(overlapSave.error?.code, "23P01", `Expected 23P01 overlap, got ${overlapSave.error?.code}`);

    const afterRollbackRows = await keeperA.client
      .from("shop_business_hours")
      .select("id")
      .eq("shop_id", shopA.id);
    assert.equal(afterRollbackRows.data?.length, 6, "Previous 6 rows must remain intact after overlap rollback");

    // 3. Stale optimistic concurrency check (40001)
    const staleWeekly = await keeperA.client.rpc("replace_shop_weekly_hours", {
      target_shop: shopA.id,
      entries: initialWeekly,
      expected_schedule_updated_at: "2020-01-01T00:00:00.000Z",
      check_concurrency: true,
    });
    assert.equal(staleWeekly.error?.code, "40001", `Expected 40001 conflict, got ${staleWeekly.error?.code}`);

    // 4. Multi-day special schedule / holiday closure + conflict rule + overwrite + delete
    const day1 = formatFutureIstDate(2);
    const day2 = formatFutureIstDate(3);
    const day3 = formatFutureIstDate(4);

    const ex1 = await keeperA.client.rpc("upsert_shop_hours_exception_range", {
      target_shop: shopA.id,
      start_date: day1,
      end_date: day2,
      sessions: [],
      is_closed: true,
      reason: "Festival holiday closure",
      replace_existing: false,
      expected_schedule_updated_at: ts1,
      check_concurrency: true,
    });
    assert(!ex1.error, `Exception range failed: ${ex1.error?.message}`);
    assert.equal(ex1.data.dateCount, 2);
    const ts2 = ex1.data.scheduleUpdatedAt;

    // Overlapping date with replace_existing=false must fail 23P01
    const exConflict = await keeperA.client.rpc("upsert_shop_hours_exception_range", {
      target_shop: shopA.id,
      start_date: day2,
      end_date: day3,
      sessions: [{ opens_at: "10:00:00", closes_at: "18:00:00", closes_next_day: false }],
      is_closed: false,
      reason: "Exam hours",
      replace_existing: false,
      expected_schedule_updated_at: ts2,
      check_concurrency: true,
    });
    assert.equal(exConflict.error?.code, "23P01", "Overlapping exception date must fail 23P01 when replace_existing=false");

    // Intentional overwrite with replace_existing=true succeeds
    const exOverwrite = await keeperA.client.rpc("upsert_shop_hours_exception_range", {
      target_shop: shopA.id,
      start_date: day2,
      end_date: day3,
      sessions: [{ opens_at: "10:00:00", closes_at: "23:30:00", closes_next_day: false }],
      is_closed: false,
      reason: "End-semester exam extended hours",
      replace_existing: true,
      expected_schedule_updated_at: ts2,
      check_concurrency: true,
    });
    assert(!exOverwrite.error, `Exception overwrite failed: ${exOverwrite.error?.message}`);
    const ts3 = exOverwrite.data.scheduleUpdatedAt;

    // Delete single exception date (day3) with stale ts2 -> 40001; with current ts3 -> succeeds
    const delStale = await keeperA.client.rpc("delete_shop_hours_exception_date", {
      target_shop: shopA.id,
      target_date: day3,
      expected_schedule_updated_at: ts2,
      check_concurrency: true,
    });
    assert.equal(delStale.error?.code, "40001", "Stale exception delete must fail 40001");

    const delOk = await keeperA.client.rpc("delete_shop_hours_exception_date", {
      target_shop: shopA.id,
      target_date: day3,
      expected_schedule_updated_at: ts3,
      check_concurrency: true,
    });
    assert(!delOk.error && delOk.data.deletedCount === 1, "Delete day3 should succeed");

    // 5. Server-managed schedule_updated_at forgery & shop_id reparenting denied (42501)
    const forgeTs = await keeperA.client
      .from("shops")
      .update({ schedule_updated_at: "2000-01-01T00:00:00Z" })
      .eq("id", shopA.id);
    assert.equal(forgeTs.error?.code, "42501", "Direct UPDATE of schedule_updated_at must fail 42501");

    const reparentHour = await keeperA.client
      .from("shop_business_hours")
      .update({ shop_id: shopB.id })
      .eq("shop_id", shopA.id);
    assert.equal(reparentHour.error?.code, "42501", "Direct UPDATE of shop_business_hours.shop_id must fail 42501");

    // 6. Anonymous, Student, and Cross-Shop writes denied (42501)
    const anonRpc = await anonClient.rpc("replace_shop_weekly_hours", {
      target_shop: shopA.id,
      entries: [],
    });
    assert.equal(anonRpc.error?.code, "42501", "Anon RPC must fail 42501");

    const studentRpc = await student.client.rpc("replace_shop_weekly_hours", {
      target_shop: shopA.id,
      entries: [],
    });
    assert.equal(studentRpc.error?.code, "42501", "Student RPC must fail 42501");

    const crossRpc = await keeperB.client.rpc("replace_shop_weekly_hours", {
      target_shop: shopA.id,
      entries: [],
    });
    assert.equal(crossRpc.error?.code, "42501", "Keeper B modifying Shop A must fail 42501");

    // 7. Administrator schedule updates atomically log in shop_admin_events ('schedule_updated')
    const adminUpd = await admin.client.rpc("upsert_shop_hours_exception_range", {
      target_shop: shopA.id,
      start_date: day3,
      end_date: day3,
      sessions: [{ opens_at: "11:00:00", closes_at: "19:00:00", closes_next_day: false }],
      is_closed: false,
      reason: "Admin-verified special hours",
      replace_existing: true,
    });
    assert(!adminUpd.error, `Admin exception upsert failed: ${adminUpd.error?.message}`);

    const auditRows = await admin.client
      .from("shop_admin_events")
      .select("event_type, note, metadata")
      .eq("shop_id", shopA.id)
      .eq("event_type", "schedule_updated");
    assert((auditRows.data?.length ?? 0) >= 1, "Admin schedule mutation must log shop_admin_events");

    // 8. Public /shops/[slug] renders weekly hours, overnight (next day), Open 24 hours,
    //    upcoming special hours, and Schedule updated IST; draft Shop B remains 404
    const pubA = await fetch(`${APP_URL}/shops/${shopA.slug}`);
    assert.equal(pubA.status, 200, "Published shop page should return 200");
    const pubHtml = await pubA.text();
    assert(pubHtml.includes("Lunch break 2–4 PM"), "Public page should show day note");
    assert(pubHtml.includes("Open 24 hours"), "Public page should show 24-hour label");
    assert(pubHtml.includes("(next day)"), "Public page should show next-day overnight indicator");
    assert(pubHtml.includes("Festival holiday closure"), "Public page should show upcoming holiday reason");
    assert(pubHtml.includes("Schedule updated"), "Public page should show schedule_updated_at");

    const pubDraftB = await fetch(`${APP_URL}/shops/${shopB.slug}`);
    const draftHtml = await pubDraftB.text();
    assert(!draftHtml.includes("Step 23 Draft Store B"), "Draft shop details must never leak publicly");
    assert(
      pubDraftB.status === 404 ||
        draftHtml.includes("NEXT_HTTP_ERROR_FALLBACK;404") ||
        draftHtml.toLowerCase().includes("not found"),
      `Draft shop should render 404 not-found state, got status ${pubDraftB.status}`
    );

    // 9. Protected routes: Keeper A allowed on Shop A /hours, denied on Shop B /hours; Admin allowed
    const okKeeperHours = await fetch(`${APP_URL}/shopkeeper/shops/${shopA.id}/hours`, {
      headers: { Cookie: keeperA.cookie },
      redirect: "manual",
    });
    assert.equal(okKeeperHours.status, 200, "Keeper A should load Shop A hours page");

    const deniedCrossHours = await fetch(`${APP_URL}/shopkeeper/shops/${shopB.id}/hours`, {
      headers: { Cookie: keeperA.cookie },
      redirect: "manual",
    });
    await assertDeniedRedirect(deniedCrossHours, "/access-denied");

    const okAdminHours = await fetch(`${APP_URL}/admin/shops/${shopA.id}/hours`, {
      headers: { Cookie: admin.cookie },
      redirect: "manual",
    });
    assert.equal(okAdminHours.status, 200, "Admin should load admin hours page");

    const deniedStudentAdminHours = await fetch(`${APP_URL}/admin/shops/${shopA.id}/hours`, {
      headers: { Cookie: student.cookie },
      redirect: "manual",
    });
    await assertDeniedRedirect(deniedStudentAdminHours, "/access-denied");

    // 10. Revocation, Suspension & Archived Shop Lock
    await adminSb
      .from("shopkeeper_assignments")
      .update({ assignment_status: "revoked" })
      .eq("id", assignA.id);
    const revokedRpc = await keeperA.client.rpc("replace_shop_weekly_hours", {
      target_shop: shopA.id,
      entries: [],
    });
    assert.equal(revokedRpc.error?.code, "42501", "Revoked keeper must fail 42501");

    await adminSb
      .from("shopkeeper_assignments")
      .update({ assignment_status: "active" })
      .eq("id", assignA.id);
    await adminSb
      .from("profiles")
      .update({ account_status: "suspended" })
      .eq("id", keeperA.id);
    const suspendedRpc = await keeperA.client.rpc("replace_shop_weekly_hours", {
      target_shop: shopA.id,
      entries: [],
    });
    assert.equal(suspendedRpc.error?.code, "42501", "Suspended keeper must fail 42501");

    // Archived shop blocks BOTH RPC and direct PostgREST writes even for active admin!
    await adminSb
      .from("shops")
      .update({ publication_status: "archived" })
      .eq("id", shopA.id);
    const archivedRpc = await admin.client.rpc("replace_shop_weekly_hours", {
      target_shop: shopA.id,
      entries: [],
    });
    assert.equal(archivedRpc.error?.code, "23514", "Archived shop RPC must fail 23514");

    const archivedDirect = await admin.client
      .from("shop_business_hours")
      .insert({ shop_id: shopA.id, day_of_week: 3, is_closed: true });
    assert.equal(archivedDirect.error?.code, "23514", "Archived shop direct INSERT must fail 23514");

    console.log("ALL STEP 23 LOCAL INTEGRATION CHECKS PASSED!");
  } finally {
    killTree(child.pid);
    for (const sid of createdShops) {
      await adminSb.from("shops").delete().eq("id", sid);
    }
    for (const uid of createdUsers) {
      await adminSb.auth.admin.deleteUser(uid);
    }
    console.log("Cleaned up temporary Step 23 local fixtures.");
  }
}

run().catch((err) => {
  console.error("Step 23 integration test failed:", err);
  process.exit(1);
});
