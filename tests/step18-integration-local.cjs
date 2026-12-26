/**
 * Step 18 Local Functional, Directory, Pagination, RLS, and Authorization Suite
 * Runs against local Supabase (127.0.0.1:54321) and Next.js dev (127.0.0.1:3018).
 * Cleans up all temporary users, shops, requests, invitations, assignments, and admin events.
 */
const assert = require("node:assert/strict");
const { execSync, spawn } = require("node:child_process");
const { createClient } = require("@supabase/supabase-js");

const PORT = 3018;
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
    assert(
      (res.headers.get("location") || "").includes(expectedTarget),
      `Expected 307 to ${expectedTarget}, got ${res.headers.get("location")}`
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
  const createdInvitationIds = [];
  const stamp = Date.now();
  const pw = "CampusConnect!2026#AdminTest";

  try {
    await waitForServer(APP_URL);
    console.log("1. Local Next.js server ready.");

    const mkUser = async (tag, name, role = "student", status = "active") => {
      const email = `step18-${tag}-${stamp}@example.com`;
      const { data, error } = await adminSb.auth.admin.createUser({
        email,
        password: pw,
        email_confirm: true,
        user_metadata: { full_name: name },
      });
      assert(!error && data.user, `Create user ${tag} failed: ${error?.message}`);
      createdUserIds.push(data.user.id);
      if (role !== "student" || status !== "active") {
        const { error: profErr } = await adminSb
          .from("profiles")
          .update({ role, account_status: status })
          .eq("id", data.user.id);
        assert(!profErr, `Update profile ${tag} failed: ${profErr?.message}`);
      }
      const client = createClient(sb.url, sb.anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: login, error: loginErr } = await client.auth.signInWithPassword({
        email,
        password: pw,
      });
      assert(!loginErr && login.session, `Login ${tag} failed: ${loginErr?.message}`);
      return {
        id: data.user.id,
        email,
        name,
        client,
        cookie: buildSupabaseAuthCookie(sb.url, login.session),
      };
    };

    const adminUser = await mkUser("admin", `Step18 Admin ${stamp}`, "admin", "active");
    const suspendedAdmin = await mkUser("suspadmin", `Step18 Suspended Admin ${stamp}`, "admin", "suspended");
    const student = await mkUser("student", `Step18 Student ${stamp}`, "student", "active");
    const applicant = await mkUser("applicant", `Step18 Applicant ${stamp}`, "student", "active");
    const keeperActive = await mkUser("keeperact", `Step18 Active Keeper ${stamp}`, "student", "active");
    const keeperRevoked = await mkUser("keeperrev", `Step18 Revoked Keeper ${stamp}`, "student", "active");

    // 2. Empty/baseline overview check before seeding shops/requests/events
    const emptyRes = await fetch(`${APP_URL}/admin`, {
      headers: { cookie: adminUser.cookie },
    });
    assert.equal(emptyRes.status, 200, "Admin overview should load cleanly");
    assert(
      (emptyRes.headers.get("cache-control") || "").includes("no-store"),
      "Admin overview must have Cache-Control: no-store"
    );
    const emptyHtml = await emptyRes.text();
    assert(emptyHtml.includes("Administrator Dashboard"), "Admin overview heading missing");
    assert(!emptyHtml.includes("We could not load platform dashboard metrics"), "Baseline overview should not error");
    console.log("2. Baseline /admin overview renders cleanly with no-store.");

    // 3. Seed published+verified shop, private draft shop, pending application, invitation,
    //    active assignment via Step 16 RPC, and revoked assignment via Step 16 RPC
    const { data: shopPub, error: pubErr } = await adminSb
      .from("shops")
      .insert({
        name: `Step18 Published Cafe ${stamp}`,
        slug: `step18-pub-cafe-${stamp}`,
        shop_type: "cafe-canteen",
        catalog_mode: "menu",
        publication_status: "published",
        verification_status: "verified",
      })
      .select("id, name, slug")
      .single();
    assert(!pubErr && shopPub, `Create published shop failed: ${pubErr?.message}`);
    createdShopIds.push(shopPub.id);

    const { data: shopDraft, error: draftErr } = await adminSb
      .from("shops")
      .insert({
        name: `Step18 Private Draft ${stamp}`,
        slug: `step18-draft-${stamp}`,
        shop_type: "print-stationery",
        catalog_mode: "services",
        publication_status: "draft",
        verification_status: "unverified",
      })
      .select("id, name, slug")
      .single();
    assert(!draftErr && shopDraft, `Create draft shop failed: ${draftErr?.message}`);
    createdShopIds.push(shopDraft.id);

    // Applicant submits a pending request for shopPub
    const { data: reqPending, error: reqPendingErr } = await applicant.client
      .from("shopkeeper_access_requests")
      .insert({
        requester_id: applicant.id,
        shop_id: shopPub.id,
        message: `Pending step 18 request ${stamp}`,
      })
      .select("id")
      .single();
    assert(!reqPendingErr && reqPending, `Pending request insert failed: ${reqPendingErr?.message}`);

    // keeperActive submits a request -> approved via real Step 16 RPC by adminUser
    const { data: reqApprove, error: reqApproveErr } = await keeperActive.client
      .from("shopkeeper_access_requests")
      .insert({
        requester_id: keeperActive.id,
        shop_id: shopPub.id,
        message: `Approve step 18 request ${stamp}`,
      })
      .select("id")
      .single();
    assert(!reqApproveErr && reqApprove, `Approve request insert failed: ${reqApproveErr?.message}`);

    const { error: rpcApproveErr } = await adminUser.client.rpc(
      "admin_approve_shopkeeper_request",
      {
        target_request: reqApprove.id,
        assign_shop_id: shopPub.id,
        assigned_role: "manager",
        verification_confirmed: true,
        verification_note: `Verified in person at cafe ${stamp}`,
      }
    );
    assert(!rpcApproveErr, `Step 16 approve RPC failed: ${rpcApproveErr?.message}`);

    // keeperRevoked gets assigned to shopDraft via Step 16 RPC, then revoked via Step 16 RPC!
    // This leaves keeperRevoked with profile.role = 'shopkeeper' but 0 active assignments.
    const { data: assignRes, error: rpcAssignErr } = await adminUser.client.rpc(
      "admin_assign_shopkeeper",
      {
        target_user: keeperRevoked.id,
        target_shop: shopDraft.id,
        assigned_role: "editor",
        verification_confirmed: true,
        verification_note: `Temporary test assignment ${stamp}`,
      }
    );
    const asgnRevokeId = assignRes && assignRes.assignment_id;
    assert(!rpcAssignErr && asgnRevokeId, `Step 16 assign RPC failed: ${rpcAssignErr?.message}`);

    const { error: rpcRevokeErr } = await adminUser.client.rpc(
      "admin_revoke_shopkeeper_assignment",
      {
        target_assignment: asgnRevokeId,
        revocation_note: `Revoked during step 18 check ${stamp}`,
      }
    );
    assert(!rpcRevokeErr, `Step 16 revoke RPC failed: ${rpcRevokeErr?.message}`);

    // Insert a sent shopkeeper invitation record
    const { data: inviteRow, error: invErr } = await adminSb
      .from("shopkeeper_invitations")
      .insert({
        recipient_name: `Step18 Invitee ${stamp}`,
        recipient_email: `step18-invitee-${stamp}@example.com`,
        invited_by: adminUser.id,
        status: "sent",
        consent_confirmed: true,
        expires_at: new Date(Date.now() + 86400000).toISOString(),
      })
      .select("id")
      .single();
    assert(!invErr && inviteRow, `Insert invitation failed: ${invErr?.message}`);
    createdInvitationIds.push(inviteRow.id);

    // 4. Verify populated /admin overview renders exact data & PostgREST joins work
    const ovRes = await fetch(`${APP_URL}/admin`, {
      headers: { cookie: adminUser.cookie },
    });
    assert.equal(ovRes.status, 200);
    const ovHtml = await ovRes.text();
    assert(!ovHtml.includes("We could not load platform dashboard metrics"), "Populated overview errored");
    assert(ovHtml.includes(applicant.name), "Recent pending applicant missing on /admin");
    assert(ovHtml.includes(`Step18 Invitee ${stamp}`), "Recent invitation missing on /admin");
    assert(ovHtml.includes("Assignment revoked"), "Recent admin event missing on /admin");
    assert(ovHtml.includes("Application approved"), "Recent approval event missing on /admin");
    assert(
      ovHtml.includes("with shopkeeper role)"),
      "Historical shopkeeper role distinction text missing"
    );
    console.log("3. Populated /admin overview metrics, recent queues, invitations, and activity verified.");

    // 5. Verify /admin/users search, role filter, status filter, and read-only posture
    const usersSearchHtml = await (
      await fetch(`${APP_URL}/admin/users?q=${encodeURIComponent(`Step18 Active Keeper ${stamp}`)}`, {
        headers: { cookie: adminUser.cookie },
      })
    ).text();
    assert(usersSearchHtml.includes(keeperActive.name), "User search should find keeperActive");
    assert(!usersSearchHtml.includes(student.name), "User search should exclude non-matching student");

    const usersShopkeeperHtml = await (
      await fetch(`${APP_URL}/admin/users?role=shopkeeper`, {
        headers: { cookie: adminUser.cookie },
      })
    ).text();
    assert(usersShopkeeperHtml.includes(keeperActive.name), "Role filter should include active shopkeeper");
    assert(usersShopkeeperHtml.includes(keeperRevoked.name), "Role filter should include historical shopkeeper");
    assert(usersShopkeeperHtml.includes("No active shop assignments"), "Revoked shopkeeper should show No active shop assignments");
    assert(usersShopkeeperHtml.includes("1 active shop"), "Active shopkeeper should show 1 active shop");
    assert(!usersShopkeeperHtml.includes(student.name), "Role filter should exclude student");

    const usersSuspendedHtml = await (
      await fetch(`${APP_URL}/admin/users?status=suspended`, {
        headers: { cookie: adminUser.cookie },
      })
    ).text();
    assert(usersSuspendedHtml.includes(suspendedAdmin.name), "Status filter should find suspended admin");
    assert(!usersSuspendedHtml.includes(student.name), "Status filter should exclude active student");
    assert(!usersSuspendedHtml.includes(keeperActive.name), "Status filter should exclude active shopkeeper");
    console.log("4. /admin/users search, role filter, status filter, and active-assignment distinction verified.");

    // 6. Verify /admin/shops search, draft/published/verified filters, and assigned shopkeeper join
    const shopsDraftHtml = await (
      await fetch(`${APP_URL}/admin/shops?publication=draft`, {
        headers: { cookie: adminUser.cookie },
      })
    ).text();
    assert(shopsDraftHtml.includes(shopDraft.name), "Admin /admin/shops must display private draft shops");
    assert(!shopsDraftHtml.includes(shopPub.name), "Draft filter must exclude published shops");
    assert(shopsDraftHtml.includes("Unassigned"), "Draft shop with revoked assignment must show Unassigned");

    const shopsPubHtml = await (
      await fetch(
        `${APP_URL}/admin/shops?publication=published&verification=verified&q=${encodeURIComponent(String(stamp))}`,
        { headers: { cookie: adminUser.cookie } }
      )
    ).text();
    assert(shopsPubHtml.includes(shopPub.name), "Published+verified shop search should match shopPub");
    assert(shopsPubHtml.includes(keeperActive.name), "Assigned shopkeeper join must render on /admin/shops");
    assert(shopsPubHtml.includes(`/shops/${shopPub.slug}`), "Published+verified shop should link to public page");
    console.log("5. /admin/shops search, publication/verification filters, draft visibility, and assigned-keeper join verified.");

    // 7. Verify /admin/activity event log and event-type filtering
    const actAllHtml = await (
      await fetch(`${APP_URL}/admin/activity`, { headers: { cookie: adminUser.cookie } })
    ).text();
    assert(actAllHtml.includes(`Verified in person at cafe ${stamp}`), "Approval verification note missing");
    assert(actAllHtml.includes(`Revoked during step 18 check ${stamp}`), "Revocation note missing");

    const actRevokedHtml = await (
      await fetch(`${APP_URL}/admin/activity?type=assignment_revoked`, {
        headers: { cookie: adminUser.cookie },
      })
    ).text();
    assert(actRevokedHtml.includes(`Revoked during step 18 check ${stamp}`), "Revoked filter should include revocation");
    assert(!actRevokedHtml.includes(`Verified in person at cafe ${stamp}`), "Revoked filter should exclude approval");
    console.log("6. /admin/activity audit history and event-type filter verified.");

    // 8. Strict authorization checks on all Step 18 admin routes
    const adminRoutes = ["/admin", "/admin/users", "/admin/shops", "/admin/activity"];
    for (const route of adminRoutes) {
      const anonRes = await fetch(`${APP_URL}${route}`, { redirect: "manual" });
      assert.equal(anonRes.status, 307, `Anon on ${route} must 307`);
      assert((anonRes.headers.get("location") || "").includes("/login"), `Anon on ${route} must redirect to /login`);

      await assertDeniedRedirect(
        await fetch(`${APP_URL}${route}`, { headers: { cookie: student.cookie }, redirect: "manual" })
      );
      await assertDeniedRedirect(
        await fetch(`${APP_URL}${route}`, { headers: { cookie: keeperActive.cookie }, redirect: "manual" })
      );
      await assertDeniedRedirect(
        await fetch(`${APP_URL}${route}`, { headers: { cookie: suspendedAdmin.cookie }, redirect: "manual" })
      );
    }

    // Direct RLS verification: student and shopkeeper cannot read private admin tables or unassigned draft shops
    for (const nonAdmin of [student, keeperActive]) {
      const { data: evRows } = await nonAdmin.client
        .from("shopkeeper_admin_events")
        .select("id");
      assert.equal((evRows ?? []).length, 0, `${nonAdmin.name} must read 0 shopkeeper_admin_events`);

      const { data: invRows } = await nonAdmin.client
        .from("shopkeeper_invitations")
        .select("id");
      assert.equal((invRows ?? []).length, 0, `${nonAdmin.name} must read 0 shopkeeper_invitations`);

      const { data: draftRows } = await nonAdmin.client
        .from("shops")
        .select("id")
        .eq("id", shopDraft.id);
      assert.equal((draftRows ?? []).length, 0, `${nonAdmin.name} must read 0 unassigned draft shops`);
    }
    console.log("7. Route authorization (anon, student, shopkeeper, suspended admin) and RLS isolation verified.");

    console.log("ALL STEP 18 LOCAL INTEGRATION CHECKS PASSED.");
  } finally {
    killTree(child.pid);
    for (const iid of createdInvitationIds) {
      await adminSb.from("shopkeeper_invitations").delete().eq("id", iid);
    }
    for (const uid of createdUserIds) {
      await adminSb.from("shopkeeper_admin_events").delete().or(`actor_id.eq.${uid},target_user_id.eq.${uid}`);
      await adminSb.from("shopkeeper_access_requests").delete().eq("requester_id", uid);
      await adminSb.from("shopkeeper_assignments").delete().eq("user_id", uid);
    }
    for (const sid of createdShopIds) {
      await adminSb.from("shopkeeper_admin_events").delete().eq("shop_id", sid);
      await adminSb.from("shopkeeper_access_requests").delete().eq("shop_id", sid);
      await adminSb.from("shopkeeper_assignments").delete().eq("shop_id", sid);
      await adminSb.from("shops").delete().eq("id", sid);
    }
    for (const uid of createdUserIds) {
      await adminSb.auth.admin.deleteUser(uid).catch(() => {});
    }
    console.log("8. All temporary Step 18 local fixtures cleaned up.");
  }
}

run().catch((err) => {
  console.error("STEP 18 LOCAL INTEGRATION FAILED:", err);
  process.exit(1);
});
