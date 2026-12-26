/**
 * Step 16 Local Transactional, Security, and Adversarial Integration Suite
 * Runs against local Supabase (127.0.0.1:54321) and Next.js dev (127.0.0.1:3016).
 * Cleans up all temporary fixtures cleanly in `finally`.
 */
const assert = require("node:assert/strict");
const { execSync, spawn } = require("node:child_process");
const { createClient } = require("@supabase/supabase-js");

const PORT = 3016;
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
  const anon = createClient(sb.url, sb.anonKey, {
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
  const createdInvIds = [];
  const stamp = Date.now();
  const pw = "CampusConnect!2026#Test";

  try {
    await waitForServer(APP_URL);
    console.log("1. Local Next.js server ready.");

    const mkUser = async (tag, name, role = "student") => {
      const email = `step16-${tag}-${stamp}@example.com`;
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

    const adminUser = await mkUser("admin", "Step16 Admin", "admin");
    const applicant1 = await mkUser("app1", "Step16 Applicant One");
    const applicant2 = await mkUser("app2", "Step16 Applicant Two");
    const invitedUser = await mkUser("inv", "Step16 Invited Vendor");

    // Seed 2 public shops
    const { data: shop1 } = await admin
      .from("shops")
      .insert({
        name: `Step16 Shop One ${stamp}`,
        slug: `step16-shop-one-${stamp}`,
        shop_type: "cafe-canteen",
        catalog_mode: "menu",
        publication_status: "published",
        verification_status: "verified",
      })
      .select("id, name")
      .single();
    createdShopIds.push(shop1.id);

    const { data: shop2 } = await admin
      .from("shops")
      .insert({
        name: `Step16 Shop Two ${stamp}`,
        slug: `step16-shop-two-${stamp}`,
        shop_type: "retail-store",
        catalog_mode: "products",
        publication_status: "published",
        verification_status: "verified",
      })
      .select("id, name")
      .single();
    createdShopIds.push(shop2.id);

    // 2. Adversarial route & RPC denial (anon, student, suspended admin, self-approval)
    const { error: anonRpcErr } = await anon.rpc("admin_approve_shopkeeper_request", {
      target_request: shop1.id,
      verification_confirmed: true,
    });
    assert(anonRpcErr, "Anon must be denied admin RPC");

    await assertDeniedRedirect(
      await fetch(`${APP_URL}/admin/shopkeeper-requests`, {
        headers: { cookie: applicant1.cookie },
        redirect: "manual",
      })
    );

    // Applicant 1 submits existing-shop request for shop1
    const { data: req1 } = await applicant1.client
      .from("shopkeeper_access_requests")
      .insert({
        requester_id: applicant1.id,
        shop_id: shop1.id,
        message: "I run Shop One on campus.",
      })
      .select("id")
      .single();

    // Student cannot self-approve
    const { error: stuSelfErr } = await applicant1.client.rpc(
      "admin_approve_shopkeeper_request",
      {
        target_request: req1.id,
        assign_shop_id: shop1.id,
        verification_confirmed: true,
      }
    );
    assert(stuSelfErr, "Student self-approval must be denied");

    // Admin cannot approve without verification_confirmed=true
    const { error: noVerifyErr } = await adminUser.client.rpc(
      "admin_approve_shopkeeper_request",
      {
        target_request: req1.id,
        assign_shop_id: shop1.id,
        verification_confirmed: false,
      }
    );
    assert(noVerifyErr, "Approval without manual verification confirmation must be denied");

    // Suspended admin cannot approve
    await admin.from("profiles").update({ account_status: "suspended" }).eq("id", adminUser.id);
    const { error: suspAdminErr } = await adminUser.client.rpc(
      "admin_approve_shopkeeper_request",
      {
        target_request: req1.id,
        assign_shop_id: shop1.id,
        verification_confirmed: true,
      }
    );
    assert(suspAdminErr, "Suspended admin must be denied approval RPC");
    await admin.from("profiles").update({ account_status: "active" }).eq("id", adminUser.id);

    // Admin self-approval denied
    const { data: adminSelfReq } = await adminUser.client
      .from("shopkeeper_access_requests")
      .insert({
        requester_id: adminUser.id,
        shop_id: shop1.id,
        message: "Admin own request test",
      })
      .select("id")
      .single();
    const { error: adminSelfApproveErr } = await adminUser.client.rpc(
      "admin_approve_shopkeeper_request",
      {
        target_request: adminSelfReq.id,
        assign_shop_id: shop1.id,
        verification_confirmed: true,
      }
    );
    assert(adminSelfApproveErr, "Admin self-approval must be denied");

    // Legacy Step 10 bypass paths MUST be closed even for an active admin
    const { error: legacyRpcErr } = await adminUser.client.rpc(
      "admin_review_shopkeeper_request",
      {
        target: req1.id,
        decision: "approved",
      }
    );
    assert(legacyRpcErr, "Legacy admin_review_shopkeeper_request RPC must be revoked from authenticated");

    const { error: directAssignInsertErr } = await adminUser.client
      .from("shopkeeper_assignments")
      .insert({
        user_id: applicant1.id,
        shop_id: shop1.id,
        assignment_role: "manager",
        assignment_status: "active",
      });
    assert(directAssignInsertErr, "Direct INSERT on shopkeeper_assignments must be revoked to prevent bypassing verification/audit");
    console.log("2. Adversarial RPC, route, and legacy-bypass closure protections verified.");

    // 3. Existing-shop approval + authorized shop access + cross-shop denial
    const { data: app1Res, error: app1Err } = await adminUser.client.rpc(
      "admin_approve_shopkeeper_request",
      {
        target_request: req1.id,
        assign_shop_id: shop1.id,
        assigned_role: "manager",
        verification_confirmed: true,
        verification_note: "Verified in person at Shop One.",
      }
    );
    assert(!app1Err && app1Res?.approved === true, `Approval 1 failed: ${app1Err?.message}`);

    // Duplicate approval must fail
    const { error: dupApproveErr } = await adminUser.client.rpc(
      "admin_approve_shopkeeper_request",
      {
        target_request: req1.id,
        assign_shop_id: shop1.id,
        verification_confirmed: true,
      }
    );
    assert(dupApproveErr, "Duplicate approval execution must fail");

    // Applicant 1 can now access /shopkeeper and /shopkeeper/shops/[shop1.id]/media, NOT shop2!
    const portalRes = await fetch(`${APP_URL}/shopkeeper`, {
      headers: { cookie: applicant1.cookie },
    });
    assert.equal(portalRes.status, 200);
    const portalHtml = await portalRes.text();
    assert(portalHtml.includes(shop1.name), "Approved shopkeeper portal must show assigned shop");

    const assignedMediaRes = await fetch(
      `${APP_URL}/shopkeeper/shops/${shop1.id}/media`,
      { headers: { cookie: applicant1.cookie } }
    );
    assert.equal(assignedMediaRes.status, 200);

    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper/shops/${shop2.id}/media`, {
        headers: { cookie: applicant1.cookie },
        redirect: "manual",
      })
    );
    console.log("3. Existing-shop approval, scoped shop access, and cross-shop isolation verified.");

    // 4. Proposed new-shop request: atomic rollback on bad slug, then draft creation (hidden from public!)
    const { data: reqNew } = await applicant2.client
      .from("shopkeeper_access_requests")
      .insert({
        requester_id: applicant2.id,
        shop_id: null,
        proposed_shop_name: `Step16 Draft Bistro ${stamp}`,
        message: "New campus bistro near hall 5.",
      })
      .select("id")
      .single();

    // Inject invalid slug -> must roll back cleanly (request stays pending, role stays student)
    const { error: rollbackErr } = await adminUser.client.rpc(
      "admin_approve_shopkeeper_request",
      {
        target_request: reqNew.id,
        create_draft_name: `Step16 Draft Bistro ${stamp}`,
        create_draft_slug: "INVALID SLUG !!",
        create_draft_type: "cafe-canteen",
        verification_confirmed: true,
      }
    );
    assert(rollbackErr, "Invalid draft slug must fail");
    const { data: reqNewAfterFail } = await admin
      .from("shopkeeper_access_requests")
      .select("request_status")
      .eq("id", reqNew.id)
      .single();
    assert.equal(reqNewAfterFail.request_status, "pending", "Rollback must keep request pending");
    const { data: app2ProfFail } = await admin
      .from("profiles")
      .select("role")
      .eq("id", applicant2.id)
      .single();
    assert.equal(app2ProfFail.role, "student", "Rollback must not promote applicant");

    // Valid draft creation approval
    const draftSlug = `step16-draft-bistro-${stamp}`;
    const { data: draftRes, error: draftErr } = await adminUser.client.rpc(
      "admin_approve_shopkeeper_request",
      {
        target_request: reqNew.id,
        create_draft_name: `Step16 Draft Bistro ${stamp}`,
        create_draft_slug: draftSlug,
        create_draft_type: "cafe-canteen",
        create_draft_catalog_mode: "menu",
        assigned_role: "manager",
        verification_confirmed: true,
        verification_note: "Verified new counter.",
      }
    );
    assert(!draftErr && draftRes?.created_draft_shop === true, `Draft approval failed: ${draftErr?.message}`);
    createdShopIds.push(draftRes.shop_id);

    // Draft shop MUST be invisible to public anon & /shops
    const { data: anonDraftCheck } = await anon
      .from("shops")
      .select("id")
      .eq("id", draftRes.shop_id);
    assert.equal(anonDraftCheck.length, 0, "Draft shop must be invisible to anon");
    const publicDirHtml = await (await fetch(`${APP_URL}/shops`)).text();
    assert(!publicDirHtml.includes(`Step16 Draft Bistro ${stamp}`), "Draft shop must not leak to /shops");
    console.log("4. Proposed-shop rollback, minimal draft creation, and public draft invisibility verified.");

    // 5. Concurrent approve + reject race test + rejection workflow
    const { data: reqRace } = await applicant2.client
      .from("shopkeeper_access_requests")
      .insert({
        requester_id: applicant2.id,
        shop_id: shop2.id,
        message: "Concurrent race test request.",
      })
      .select("id")
      .single();

    const [raceApprove, raceReject] = await Promise.all([
      adminUser.client.rpc("admin_approve_shopkeeper_request", {
        target_request: reqRace.id,
        assign_shop_id: shop2.id,
        verification_confirmed: true,
      }),
      adminUser.client.rpc("admin_reject_shopkeeper_request", {
        target_request: reqRace.id,
        reason: "Concurrent rejection check.",
      }),
    ]);
    const successes = [!raceApprove.error, !raceReject.error].filter(Boolean).length;
    assert.equal(successes, 1, "Exactly one concurrent approve/reject decision must succeed");

    // Dedicated rejection test (applicant with no shopkeeper permissions)
    const rejApplicant = await mkUser("rej", "Step16 Rejected User");
    const { data: reqRej } = await rejApplicant.client
      .from("shopkeeper_access_requests")
      .insert({
        requester_id: rejApplicant.id,
        shop_id: shop1.id,
        message: "Unverified claim.",
      })
      .select("id")
      .single();
    const { data: rejOk, error: rejErr } = await adminUser.client.rpc(
      "admin_reject_shopkeeper_request",
      {
        target_request: reqRej.id,
        reason: "Could not verify association with shop owner.",
      }
    );
    assert(!rejErr && rejOk === true, `Rejection failed: ${rejErr?.message}`);
    const { data: rejProf } = await admin.from("profiles").select("role").eq("id", rejApplicant.id).single();
    assert.equal(rejProf.role, "student", "Rejected applicant must not be promoted");
    const rejStatusHtml = await (
      await fetch(`${APP_URL}/account/shopkeeper-requests`, {
        headers: { cookie: rejApplicant.cookie },
      })
    ).text();
    assert(rejStatusHtml.includes("Rejected"));
    assert(rejStatusHtml.includes("Could not verify association with shop owner."));
    console.log("5. Concurrent decision locking and rejection workflow verified.");

    // 6. Activated invitation assignment vs non-activated invitation denial
    const { data: sentInv } = await admin
      .from("shopkeeper_invitations")
      .insert({
        recipient_email: invitedUser.email,
        recipient_name: "Step16 Invited Vendor",
        invited_by: adminUser.id,
        auth_user_id: invitedUser.id,
        status: "sent",
        consent_confirmed: true,
      })
      .select("id")
      .single();
    createdInvIds.push(sentInv.id);

    // Non-activated ('sent') invitation MUST be rejected
    const { error: sentAssignErr } = await adminUser.client.rpc(
      "admin_assign_shopkeeper",
      {
        target_user: invitedUser.id,
        target_shop: shop2.id,
        source_invitation: sentInv.id,
        verification_confirmed: true,
      }
    );
    assert(sentAssignErr, "Non-activated invitation must not be assignable");

    // Mark activated -> assignment succeeds
    await admin
      .from("shopkeeper_invitations")
      .update({ status: "activated", activated_at: new Date().toISOString() })
      .eq("id", sentInv.id);
    const { data: invAssignRes, error: invAssignErr } = await adminUser.client.rpc(
      "admin_assign_shopkeeper",
      {
        target_user: invitedUser.id,
        target_shop: shop2.id,
        assigned_role: "editor",
        source_invitation: sentInv.id,
        verification_confirmed: true,
        verification_note: "Confirmed invited vendor identity.",
      }
    );
    assert(!invAssignErr && invAssignRes?.assigned === true, `Activated invite assign failed: ${invAssignErr?.message}`);
    console.log("6. Activated invitation verification and assignment verified.");

    // 7. Multiple assignments, duplicate prevention, immediate revocation while session active
    const { data: secondAsgn, error: secondErr } = await adminUser.client.rpc(
      "admin_assign_shopkeeper",
      {
        target_user: applicant1.id,
        target_shop: shop2.id,
        assigned_role: "editor",
        verification_confirmed: true,
      }
    );
    assert(!secondErr && secondAsgn?.assigned === true, `Second assignment failed: ${secondErr?.message}`);

    // Duplicate active assignment rejected (23505)
    const { error: dupAsgnErr } = await adminUser.client.rpc(
      "admin_assign_shopkeeper",
      {
        target_user: applicant1.id,
        target_shop: shop2.id,
        verification_confirmed: true,
      }
    );
    assert.equal(dupAsgnErr?.code, "23505", "Duplicate active assignment must fail with 23505");

    // Revoke shop2 while applicant1 session stays active -> shop2 denied, shop1 STILL allowed!
    const { data: rev1Res, error: rev1Err } = await adminUser.client.rpc(
      "admin_revoke_shopkeeper_assignment",
      {
        target_assignment: secondAsgn.assignment_id,
        revocation_note: "No longer managing Shop Two.",
      }
    );
    assert(!rev1Err && rev1Res?.remaining_active_assignments === 1);

    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper/shops/${shop2.id}/media`, {
        headers: { cookie: applicant1.cookie },
        redirect: "manual",
      })
    );
    const stillOkShop1 = await fetch(
      `${APP_URL}/shopkeeper/shops/${shop1.id}/media`,
      { headers: { cookie: applicant1.cookie } }
    );
    assert.equal(stillOkShop1.status, 200, "Unrelated active assignment must remain intact");

    // Revoke final remaining assignment (shop1) -> /shopkeeper immediately denied while /account still works!
    const { data: rev2Res, error: rev2Err } = await adminUser.client.rpc(
      "admin_revoke_shopkeeper_assignment",
      {
        target_assignment: app1Res.assignment_id,
        revocation_note: "Shop lease ended.",
      }
    );
    assert(!rev2Err && rev2Res?.remaining_active_assignments === 0);

    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper`, {
        headers: { cookie: applicant1.cookie },
        redirect: "manual",
      })
    );
    const accAfterRevoke = await fetch(`${APP_URL}/account`, {
      headers: { cookie: applicant1.cookie },
    });
    assert.equal(accAfterRevoke.status, 200, "Ordinary /account access must remain intact after revocation");
    const accHtml = await accAfterRevoke.text();
    assert(!accHtml.includes("Open shopkeeper area"), "Revoked user must not see shopkeeper management link");

    // Verify admin accountability events exist and are private from non-admins
    const { data: adminEvents } = await adminUser.client
      .from("shopkeeper_admin_events")
      .select("id, event_type")
      .eq("target_user_id", applicant1.id);
    assert(adminEvents && adminEvents.length >= 4, "Admin accountability events should record approvals, assignments, and revocations");

    const { data: studentEvents } = await applicant1.client
      .from("shopkeeper_admin_events")
      .select("id");
    assert.equal(studentEvents.length, 0, "Non-admins must not read private admin event log");
    console.log("7. Multi-shop assignment, live revocation, access removal, and private audit log verified.");

    console.log("ALL STEP 16 LOCAL INTEGRATION CHECKS PASSED.");
  } finally {
    killTree(child.pid);
    for (const invId of createdInvIds) {
      await admin.from("shopkeeper_invitations").delete().eq("id", invId);
    }
    for (const uid of createdUserIds) {
      await admin.from("shopkeeper_admin_events").delete().eq("target_user_id", uid);
      await admin.from("shopkeeper_admin_events").delete().eq("actor_id", uid);
      await admin.from("shopkeeper_assignments").delete().eq("user_id", uid);
      await admin.from("shopkeeper_access_requests").delete().eq("requester_id", uid);
      await admin.from("shopkeeper_access_requests").delete().eq("reviewed_by", uid);
    }
    for (const sid of createdShopIds) {
      await admin.from("shops").delete().eq("id", sid);
    }
    for (const uid of createdUserIds) {
      await admin.auth.admin.deleteUser(uid).catch(() => {});
    }
    console.log("8. All temporary local fixtures cleaned up.");
  }
}

run().catch((err) => {
  console.error("STEP 16 LOCAL INTEGRATION FAILED:", err);
  process.exit(1);
});
