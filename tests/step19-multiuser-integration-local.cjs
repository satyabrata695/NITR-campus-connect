/**
 * Step 19 Integrated Multi-User Permission, Security, Concurrency, Storage & Regression Suite
 * Runs against local Supabase (127.0.0.1:54321), local Mailpit (127.0.0.1:54324),
 * and Next.js dev (127.0.0.1:3019).
 * Cleans up ALL temporary users, shops, requests, invitations, assignments, admin events,
 * Storage objects, and Mailpit messages.
 */
const assert = require("node:assert/strict");
const { execSync, spawn } = require("node:child_process");
const sharp = require("sharp");
const { createClient } = require("@supabase/supabase-js");

const PORT = 3019;
const APP_URL = `http://127.0.0.1:${PORT}`;
const MAILPIT_API = "http://127.0.0.1:54324/api/v1";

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
  if (res.status === 307 || res.status === 302) {
    assert(
      (res.headers.get("location") || "").includes(expectedTarget),
      `Expected redirect to ${expectedTarget}, got ${res.headers.get("location")}`
    );
  } else {
    const body = await res.text();
    assert(
      body.includes(expectedTarget),
      `Expected redirect to ${expectedTarget}, got status ${res.status}`
    );
  }
}

async function findMailpitMessage(email, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await fetch(`${MAILPIT_API}/messages`);
    if (res.status === 200) {
      const json = await res.json();
      const match = (json.messages || []).find((m) =>
        (m.To || []).some((t) => (t.Address || "").toLowerCase() === email.toLowerCase())
      );
      if (match) return match;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for Mailpit email to ${email}`);
}

async function extractVerifyLink(messageId) {
  const res = await fetch(`${MAILPIT_API}/message/${messageId}`);
  assert.equal(res.status, 200);
  const detail = await res.json();
  const rawBody = `${detail.HTML || ""}\n${detail.Text || ""}`;
  const match = rawBody.match(/https?:\/\/127\.0\.0\.1:54321\/auth\/v1\/verify[^\s"'<>]+/i);
  assert(match, `No Supabase verify link found in Mailpit message ${messageId}`);
  return match[0].replace(/&amp;/g, "&");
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
  const createdMailpitIds = [];
  const stamp = Date.now();
  const pw = "CampusConnect!2026#Step19";

  const signIn = async (email, password) => {
    const client = createClient(sb.url, sb.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    assert(!error && data.session, `Sign in failed for ${email}: ${error?.message}`);
    return {
      client,
      session: data.session,
      cookie: buildSupabaseAuthCookie(sb.url, data.session),
    };
  };

  const mkUser = async (tag, name, role = "student", status = "active") => {
    const email = `step19-${tag}-${stamp}@example.com`;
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
    const auth = await signIn(email, pw);
    return { id: data.user.id, email, name, ...auth };
  };

  try {
    await waitForServer(APP_URL);
    console.log("1. Local Next.js server ready.");

    // --- A. Database security regression: 16 tables RLS + FORCE RLS ---
    const rlsQueryOut = execSync(
      'npx supabase db query --local "select count(*) as total_tables, count(*) filter (where relrowsecurity and relforcerowsecurity) as protected_tables from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = \'public\' and c.relkind = \'r\';"',
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
    );
    assert(
      rlsQueryOut.includes('"total_tables": 16') && rlsQueryOut.includes('"protected_tables": 16'),
      `Expected 16/16 public tables with RLS+FORCE RLS, got: ${rlsQueryOut}`
    );
    console.log("2. Verified 16/16 public tables have RLS + FORCE RLS enabled.");

    // --- B. Create core multi-user fixtures & shops ---
    const adminUser = await mkUser("admin", `Step19 Admin ${stamp}`, "admin", "active");
    const suspendedAdmin = await mkUser("suspadmin", `Step19 SuspAdmin ${stamp}`, "admin", "suspended");
    const student = await mkUser("student", `Step19 Student ${stamp}`, "student", "active");
    const pendingApplicant = await mkUser("pending", `Step19 Pending ${stamp}`, "student", "active");
    const keeperA = await mkUser("keeperA", `Step19 KeeperA ${stamp}`, "student", "active");
    const keeperB = await mkUser("keeperB", `Step19 KeeperB ${stamp}`, "student", "active");
    const suspendedKeeper = await mkUser("suspkeeper", `Step19 SuspKeeper ${stamp}`, "shopkeeper", "suspended");
    const raceApplicant = await mkUser("raceapp", `Step19 RaceApp ${stamp}`, "student", "active");
    const failApplicant = await mkUser("failapp", `Step19 FailApp ${stamp}`, "student", "active");

    const mkShop = async (tag, name, pub, ver, type = "cafe-canteen", mode = "menu") => {
      const { data, error } = await adminSb
        .from("shops")
        .insert({
          name,
          slug: `step19-${tag}-${stamp}`,
          shop_type: type,
          catalog_mode: mode,
          publication_status: pub,
          verification_status: ver,
        })
        .select("id, name, slug")
        .single();
      assert(!error && data, `Create shop ${tag} failed: ${error?.message}`);
      createdShopIds.push(data.id);
      return data;
    };

    const shopA = await mkShop("shop-a", `Step19 Cafe A ${stamp}`, "published", "verified");
    const shopB = await mkShop("shop-b", `Step19 Cafe B ${stamp}`, "published", "verified");
    const shopShared = await mkShop("shared", `Step19 Shared Mart ${stamp}`, "published", "verified", "retail-store", "products");
    const shopDraft = await mkShop("draft", `Step19 Private Draft ${stamp}`, "draft", "unverified", "print-stationery", "services");
    const shopArchived = await mkShop("archived", `Step19 Archived ${stamp}`, "archived", "verified");

    // Seed catalogue item on shopA for public regression check
    const { data: catA } = await adminSb
      .from("catalog_categories")
      .insert({ shop_id: shopA.id, name: "Drinks", sort_order: 0 })
      .select("id")
      .single();
    await adminSb.from("catalog_items").insert({
      shop_id: shopA.id,
      catalog_category_id: catA.id,
      name: `Filter Coffee ${stamp}`,
      item_type: "food",
      price: 25,
      availability_status: "available",
      sort_order: 0,
    });

    // Assign keeperA -> shopA + shopShared; keeperB -> shopB + shopShared; suspendedKeeper -> shopA
    const { data: asgnKeeperAShopA } = await adminUser.client.rpc("admin_assign_shopkeeper", {
      target_user: keeperA.id,
      target_shop: shopA.id,
      assigned_role: "manager",
      verification_confirmed: true,
      verification_note: "Verified Keeper A for Shop A",
    });
    const { data: asgnKeeperAShared } = await adminUser.client.rpc("admin_assign_shopkeeper", {
      target_user: keeperA.id,
      target_shop: shopShared.id,
      assigned_role: "editor",
      verification_confirmed: true,
      verification_note: "Verified Keeper A for Shared Mart",
    });
    const { data: asgnKeeperBShopB } = await adminUser.client.rpc("admin_assign_shopkeeper", {
      target_user: keeperB.id,
      target_shop: shopB.id,
      assigned_role: "manager",
      verification_confirmed: true,
      verification_note: "Verified Keeper B for Shop B",
    });
    await adminUser.client.rpc("admin_assign_shopkeeper", {
      target_user: keeperB.id,
      target_shop: shopShared.id,
      assigned_role: "manager",
      verification_confirmed: true,
      verification_note: "Verified Keeper B for Shared Mart",
    });
    await adminSb.from("shopkeeper_assignments").insert({
      user_id: suspendedKeeper.id,
      shop_id: shopA.id,
      assignment_role: "manager",
      assignment_status: "active",
    });
    assert(asgnKeeperAShopA?.assignment_id && asgnKeeperAShared?.assignment_id && asgnKeeperBShopB?.assignment_id);

    // Pending applicant submits a request (stays pending)
    const { data: pendingReq } = await pendingApplicant.client
      .from("shopkeeper_access_requests")
      .insert({
        requester_id: pendingApplicant.id,
        shop_id: shopA.id,
        message: "Pending access check",
      })
      .select("id")
      .single();
    assert(pendingReq?.id);
    console.log("3. Core multi-user & multi-shop fixtures provisioned.");

    // --- C. Complete End-to-End Self-Service Onboarding (Register + Role-Injection Check -> Confirm -> Apply -> Approve -> Portal) ---
    const selfEmail = `step19-self-${stamp}@example.com`;
    const selfClient = createClient(sb.url, sb.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: signUpData, error: signUpErr } = await selfClient.auth.signUp({
      email: selfEmail,
      password: pw,
      options: {
        data: {
          full_name: `Step19 Self Applicant ${stamp}`,
          role: "admin", // adversarial metadata injection — MUST be ignored by DB trigger
        },
        emailRedirectTo: `${APP_URL}/auth/callback`,
      },
    });
    assert(!signUpErr && signUpData.user, `Self signup failed: ${signUpErr?.message}`);
    createdUserIds.push(signUpData.user.id);

    if (!signUpData.session) {
      const confirmMsg = await findMailpitMessage(selfEmail);
      createdMailpitIds.push(confirmMsg.ID);
      const confirmLink = await extractVerifyLink(confirmMsg.ID);
      const confirmRes = await fetch(confirmLink, { redirect: "manual" });
      assert(confirmRes.status === 302 || confirmRes.status === 303);
    } else {
      await adminSb.auth.admin.updateUserById(signUpData.user.id, { email_confirm: true });
    }

    const { data: selfProfInit } = await adminSb
      .from("profiles")
      .select("role, account_status")
      .eq("id", signUpData.user.id)
      .single();
    assert.equal(selfProfInit.role, "student", "Injected role='admin' in signup metadata MUST be ignored");

    // Verify genuine password recovery email delivery via local Mailpit
    const { error: recErr } = await selfClient.auth.resetPasswordForEmail(selfEmail, {
      redirectTo: `${APP_URL}/auth/recovery`,
    });
    assert(!recErr, `Password recovery request failed: ${recErr?.message}`);
    const recMsg = await findMailpitMessage(selfEmail);
    createdMailpitIds.push(recMsg.ID);
    const recLink = await extractVerifyLink(recMsg.ID);
    assert(recLink.includes("type=recovery"), "Recovery Mailpit email must contain type=recovery link");

    const selfAuth = await signIn(selfEmail, pw);
    const { data: selfReq, error: selfReqErr } = await selfAuth.client
      .from("shopkeeper_access_requests")
      .insert({
        requester_id: signUpData.user.id,
        shop_id: shopA.id,
        message: "Evening shift manager at Cafe A",
      })
      .select("id, request_status")
      .single();
    assert(!selfReqErr && selfReq.request_status === "pending");

    // Denied /shopkeeper before approval
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper`, { headers: { cookie: selfAuth.cookie }, redirect: "manual" })
    );

    // Admin approves with manual ownership verification
    const { data: selfAppResult, error: selfAppErr } = await adminUser.client.rpc(
      "admin_approve_shopkeeper_request",
      {
        target_request: selfReq.id,
        assign_shop_id: shopA.id,
        assigned_role: "manager",
        verification_confirmed: true,
        verification_note: "Verified in person for Step 19 E2E",
      }
    );
    assert(!selfAppErr && selfAppResult?.approved === true, `Self approval failed: ${selfAppErr?.message}`);

    // Now selfAuth accesses /shopkeeper and /shopkeeper/shops/[shopA.id], denied shopB
    const selfDash = await fetch(`${APP_URL}/shopkeeper/shops/${shopA.id}`, {
      headers: { cookie: selfAuth.cookie },
    });
    assert.equal(selfDash.status, 200);
    assert((await selfDash.text()).includes(shopA.name));
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper/shops/${shopB.id}`, {
        headers: { cookie: selfAuth.cookie },
        redirect: "manual",
      })
    );
    console.log("4. Complete E2E self-service onboarding verified (register -> confirm -> apply -> approve -> portal + cross-shop denial).");

    // --- D. Complete End-to-End Administrator Invitation Onboarding (Invite -> Mailpit -> Set PW -> Activate -> Assign -> Portal) ---
    const invitedEmail = `step19-invited-${stamp}@example.com`;
    const { data: invRec, error: invRecErr } = await adminUser.client
      .from("shopkeeper_invitations")
      .insert({
        recipient_email: invitedEmail,
        recipient_name: `Step19 Invited Keeper ${stamp}`,
        invited_by: adminUser.id,
        consent_confirmed: true,
        onboarding_note: "Verified at Hall 5 desk",
      })
      .select("id")
      .single();
    assert(!invRecErr && invRec?.id);
    createdInvitationIds.push(invRec.id);

    const { data: invAuthData, error: invSendErr } = await adminSb.auth.admin.inviteUserByEmail(
      invitedEmail,
      {
        data: { full_name: `Step19 Invited Keeper ${stamp}` },
        redirectTo: `${APP_URL}/auth/invite`,
      }
    );
    assert(!invSendErr && invAuthData.user);
    createdUserIds.push(invAuthData.user.id);

    await adminUser.client
      .from("shopkeeper_invitations")
      .update({
        status: "sent",
        auth_user_id: invAuthData.user.id,
        sent_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 86400000).toISOString(),
      })
      .eq("id", invRec.id);

    const invMail = await findMailpitMessage(invitedEmail);
    createdMailpitIds.push(invMail.ID);
    const invLink = await extractVerifyLink(invMail.ID);
    const invVerifyRes = await fetch(invLink, { redirect: "manual" });
    assert(invVerifyRes.status === 302 || invVerifyRes.status === 303);
    const invRedirect = new URL(invVerifyRes.headers.get("location") || "");
    const invHash = new URLSearchParams(invRedirect.hash.replace(/^#/, ""));
    const invAccessToken = invHash.get("access_token");
    const invRefreshToken = invHash.get("refresh_token");
    assert(invAccessToken && invRefreshToken, "Missing tokens from Mailpit invite verify redirect");

    // Verify /auth/invite POST binds user-specific cookie & /accept-invite emits Referrer-Policy: no-referrer
    const postInvRes = await fetch(`${APP_URL}/auth/invite`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: APP_URL },
      body: JSON.stringify({ accessToken: invAccessToken, refreshToken: invRefreshToken }),
    });
    assert.equal(postInvRes.status, 200);
    const invCookies = (postInvRes.headers.getSetCookie ? postInvRes.headers.getSetCookie() : [])
      .map((c) => c.split(";")[0])
      .join("; ");
    assert(invCookies.includes(`nitr_invite_session=${invAuthData.user.id}`));

    const acceptPageRes = await fetch(`${APP_URL}/accept-invite`, {
      headers: { cookie: invCookies },
    });
    assert.equal(acceptPageRes.status, 200);
    assert.equal(acceptPageRes.headers.get("referrer-policy"), "no-referrer");

    // Establish own password & activate
    const invClient = createClient(sb.url, sb.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    await invClient.auth.setSession({ access_token: invAccessToken, refresh_token: invRefreshToken });
    const invPw = "InvitedOwnPassword!2026#Safe";
    const { error: invPwErr } = await invClient.auth.updateUser({ password: invPw });
    assert(!invPwErr, `Invited password set failed: ${invPwErr?.message}`);
    const { data: actOk, error: actErr } = await invClient.rpc("mark_own_shopkeeper_invitation_activated");
    assert(!actErr && actOk === true, `Invitation activation failed: ${actErr?.message}`);

    // Replayed invitation acceptance MUST fail
    const { data: replayCheck } = await invClient.rpc("has_active_shopkeeper_invitation");
    assert.equal(replayCheck, false, "Activated invitation must not remain active for replay");
    const replayPost = await fetch(`${APP_URL}/auth/invite`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: APP_URL },
      body: JSON.stringify({ accessToken: invAccessToken, refreshToken: invRefreshToken }),
    });
    assert.equal(replayPost.status, 401, "Replayed POST /auth/invite must return 401");

    // Forged nitr_invite_session on student MUST fail
    const forgedAcceptHtml = await (
      await fetch(`${APP_URL}/accept-invite`, {
        headers: { cookie: `${student.cookie}; nitr_invite_session=${student.id}` },
      })
    ).text();
    assert(forgedAcceptHtml.includes("Open the invitation link from your email"));

    // Sign in with new password -> still least-privileged, denied /shopkeeper until admin assigns
    const invSignedIn = await signIn(invitedEmail, invPw);
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper`, { headers: { cookie: invSignedIn.cookie }, redirect: "manual" })
    );

    // Admin assigns shopDraft via Step 16 RPC with source_invitation
    const { data: invAssignRes, error: invAssignErr } = await adminUser.client.rpc(
      "admin_assign_shopkeeper",
      {
        target_user: invAuthData.user.id,
        target_shop: shopDraft.id,
        assigned_role: "manager",
        source_invitation: invRec.id,
        verification_confirmed: true,
        verification_note: "Verified invited vendor for draft shop",
      }
    );
    assert(!invAssignErr && invAssignRes?.assigned === true, `Invited assignment failed: ${invAssignErr?.message}`);

    // Invited user now accesses /shopkeeper/shops/[shopDraft.id] and is denied shopA
    const invDash = await fetch(`${APP_URL}/shopkeeper/shops/${shopDraft.id}`, {
      headers: { cookie: invSignedIn.cookie },
    });
    assert.equal(invDash.status, 200);
    assert((await invDash.text()).includes(shopDraft.name));
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper/shops/${shopA.id}`, {
        headers: { cookie: invSignedIn.cookie },
        redirect: "manual",
      })
    );
    console.log("5. Complete E2E invitation onboarding, replay protection, forged-marker rejection, and assignment verified.");

    // --- E. Authentication & Session Checks (invalid login, logout, corrupted cookie, safe redirects) ---
    const badLoginClient = createClient(sb.url, sb.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { error: badLoginErr } = await badLoginClient.auth.signInWithPassword({
      email: student.email,
      password: "WrongPassword!999",
    });
    assert(badLoginErr, "Invalid password must be rejected");

    // Corrupted session cookie on protected routes -> 307 /login
    for (const r of ["/account", "/shopkeeper", "/admin"]) {
      const badCookieRes = await fetch(`${APP_URL}${r}`, {
        headers: { cookie: "sb-127-auth-token=base64-not-valid-session" },
        redirect: "manual",
      });
      assert.equal(badCookieRes.status, 307);
      assert((badCookieRes.headers.get("location") || "").includes("/login"));
    }

    // Logout invalidates session: access after signOut fails
    const logoutClient = createClient(sb.url, sb.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: tmpLogin } = await logoutClient.auth.signInWithPassword({
      email: student.email,
      password: pw,
    });
    const tmpCookie = buildSupabaseAuthCookie(sb.url, tmpLogin.session);
    await logoutClient.auth.signOut({ scope: "local" });
    const postLogoutRes = await fetch(`${APP_URL}/account`, {
      headers: { cookie: tmpCookie },
      redirect: "manual",
    });
    assert.equal(postLogoutRes.status, 307, "Revoked/logged-out token must not retain /account access");
    console.log("6. Authentication, invalid login, corrupted cookie, and post-logout denial verified.");

    // --- F. Legacy Step 10 Bypass Regression + Adversarial Permission Matrix ---
    // 1. Legacy admin_review_shopkeeper_request must fail even for active admin
    const { error: legacyRpcErr } = await adminUser.client.rpc("admin_review_shopkeeper_request", {
      target_request: pendingReq.id,
      decision: "approved",
      assigned_role: "manager",
      reason: null,
    });
    assert(legacyRpcErr, "Legacy Step 10 admin_review_shopkeeper_request MUST remain revoked");

    // 2. Direct INSERT/UPDATE/DELETE on shopkeeper_assignments must fail even for active admin
    const { error: dirInsErr } = await adminUser.client.from("shopkeeper_assignments").insert({
      user_id: student.id,
      shop_id: shopA.id,
      assignment_role: "manager",
      assignment_status: "active",
    });
    assert(dirInsErr, "Direct INSERT on shopkeeper_assignments MUST remain blocked");

    const { error: dirUpdErr } = await adminUser.client
      .from("shopkeeper_assignments")
      .update({ assignment_status: "revoked" })
      .eq("id", asgnKeeperAShopA.assignment_id);
    assert(dirUpdErr, "Direct UPDATE on shopkeeper_assignments MUST remain blocked");

    const { error: dirDelErr } = await adminUser.client
      .from("shopkeeper_assignments")
      .delete()
      .eq("id", asgnKeeperAShopA.assignment_id);
    assert(dirDelErr, "Direct DELETE on shopkeeper_assignments MUST remain blocked");

    // 3. Adversarial self-promotion, forged requester, forged reviewer, unverified approval, self-assignment, non-admin RPCs
    const { error: selfAdminErr } = await student.client
      .from("profiles")
      .update({ role: "admin" })
      .eq("id", student.id);
    assert(selfAdminErr, "Student self-promotion to admin must fail");

    const { error: selfKeeperErr } = await student.client
      .from("profiles")
      .update({ role: "shopkeeper", account_status: "active" })
      .eq("id", student.id);
    assert(selfKeeperErr, "Student self-promotion to shopkeeper must fail");

    const { error: forgedReqErr } = await student.client
      .from("shopkeeper_access_requests")
      .insert({ requester_id: keeperA.id, shop_id: shopB.id, message: "Forged identity" });
    assert(forgedReqErr, "Forged requester_id must fail RLS");

    const { error: unverifiedAppErr } = await adminUser.client.rpc("admin_approve_shopkeeper_request", {
      target_request: pendingReq.id,
      assign_shop_id: shopA.id,
      assigned_role: "manager",
      verification_confirmed: false,
      verification_note: "Skipped verification",
    });
    assert(unverifiedAppErr, "Approval without verification_confirmed=true must fail");

    const { error: selfAssignErr } = await adminUser.client.rpc("admin_assign_shopkeeper", {
      target_user: adminUser.id,
      target_shop: shopA.id,
      assigned_role: "manager",
      verification_confirmed: true,
      verification_note: "Self assign attempt",
    });
    assert(selfAssignErr, "Admin self-assignment must fail");

    for (const nonAdmin of [student, keeperA, suspendedAdmin]) {
      const { error: e1 } = await nonAdmin.client.rpc("admin_approve_shopkeeper_request", {
        target_request: pendingReq.id,
        assign_shop_id: shopA.id,
        assigned_role: "manager",
        verification_confirmed: true,
      });
      assert(e1, `${nonAdmin.name} must be denied admin_approve_shopkeeper_request`);

      const { error: e2 } = await nonAdmin.client.rpc("admin_revoke_shopkeeper_assignment", {
        target_assignment: asgnKeeperAShopA.assignment_id,
      });
      assert(e2, `${nonAdmin.name} must be denied admin_revoke_shopkeeper_assignment`);

      const { error: e3 } = await nonAdmin.client.rpc("admin_get_user_auth_summary", {
        target_user: student.id,
      });
      assert(e3, `${nonAdmin.name} must be denied admin_get_user_auth_summary`);
    }

    // Cross-user private application retrieval returns 0 rows
    const { data: crossAppRows } = await student.client
      .from("shopkeeper_access_requests")
      .select("id")
      .eq("id", pendingReq.id);
    assert.equal((crossAppRows ?? []).length, 0, "Student must not see another user's pending request");

    // Suspended keeper denied /shopkeeper and /admin
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper`, { headers: { cookie: suspendedKeeper.cookie }, redirect: "manual" })
    );
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/admin`, { headers: { cookie: suspendedAdmin.cookie }, redirect: "manual" })
    );
    console.log("7. Legacy Step 10 bypass closure & adversarial permission matrix verified.");

    // --- G. Transactional Consistency & Concurrency ---
    // 1. Concurrent approve vs reject on same pending request -> exactly 1 succeeds, 1 fails, 1 event row
    const { data: raceReq } = await raceApplicant.client
      .from("shopkeeper_access_requests")
      .insert({ requester_id: raceApplicant.id, shop_id: shopB.id, message: "Concurrency check" })
      .select("id")
      .single();

    const [raceApprove, raceReject] = await Promise.all([
      adminUser.client.rpc("admin_approve_shopkeeper_request", {
        target_request: raceReq.id,
        assign_shop_id: shopB.id,
        assigned_role: "manager",
        verification_confirmed: true,
        verification_note: "Concurrent approve",
      }),
      adminUser.client.rpc("admin_reject_shopkeeper_request", {
        target_request: raceReq.id,
        reason: "Concurrent reject",
      }),
    ]);
    const successes = [!raceApprove.error, !raceReject.error].filter(Boolean).length;
    assert.equal(successes, 1, `Exactly 1 concurrent decision must succeed (got ${successes})`);
    const { data: raceEvents } = await adminSb
      .from("shopkeeper_admin_events")
      .select("id, event_type")
      .eq("request_id", raceReq.id);
    assert.equal(raceEvents.length, 1, "Concurrent decision must produce exactly 1 accountability event");

    // 2. Duplicate active assignment rejected (23505)
    const { error: dupAssignErr } = await adminUser.client.rpc("admin_assign_shopkeeper", {
      target_user: keeperB.id,
      target_shop: shopB.id,
      assigned_role: "manager",
      verification_confirmed: true,
    });
    assert.equal(dupAssignErr?.code, "23505", "Duplicate active assignment must fail with 23505");

    // 3. Proposed-shop creation failure (duplicate slug) rolls back cleanly
    const { data: failReq } = await failApplicant.client
      .from("shopkeeper_access_requests")
      .insert({ requester_id: failApplicant.id, proposed_shop_name: "Rollback Test Shop", message: "New shop" })
      .select("id")
      .single();

    const { error: slugClashErr } = await adminUser.client.rpc("admin_approve_shopkeeper_request", {
      target_request: failReq.id,
      create_draft_name: "Rollback Test Shop",
      create_draft_slug: shopA.slug, // intentional duplicate slug collision
      create_draft_type: "cafe-canteen",
      create_draft_catalog_mode: "menu",
      assigned_role: "manager",
      verification_confirmed: true,
      verification_note: "Should rollback",
    });
    assert(slugClashErr, "Duplicate slug during proposed-shop approval must fail");
    const { data: failReqAfter } = await adminSb
      .from("shopkeeper_access_requests")
      .select("request_status")
      .eq("id", failReq.id)
      .single();
    const { data: failProfAfter } = await adminSb
      .from("profiles")
      .select("role")
      .eq("id", failApplicant.id)
      .single();
    assert.equal(failReqAfter.request_status, "pending", "Failed approval must roll back request_status");
    assert.equal(failProfAfter.role, "student", "Failed approval must roll back profile role");
    console.log("8. Transactional consistency (approve/reject race, duplicate assignment, rollback on slug clash) verified.");

    // --- H. Private Storage Verification (Avatar, Shop Image, Cover, Cross-Shop, Revoked, Suspended, Cleanup) ---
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

    // Own avatar upload + delete
    const avForm = new FormData();
    avForm.append("file", new Blob([png1], { type: "image/png" }), "avatar.png");
    const avUpRes = await fetch(`${APP_URL}/api/media/avatar`, {
      method: "POST",
      headers: { cookie: student.cookie, origin: APP_URL },
      body: avForm,
    });
    assert(avUpRes.status === 200 || avUpRes.status === 201, `Own avatar upload failed (${avUpRes.status})`);

    // Suspended account denied avatar upload
    const suspAvRes = await fetch(`${APP_URL}/api/media/avatar`, {
      method: "POST",
      headers: { cookie: suspendedKeeper.cookie, origin: APP_URL },
      body: avForm,
    });
    assert.equal(suspAvRes.status, 403, "Suspended user must be denied avatar upload");

    const avDelRes = await fetch(`${APP_URL}/api/media/avatar`, {
      method: "DELETE",
      headers: { cookie: student.cookie, origin: APP_URL },
    });
    assert.equal(avDelRes.status, 200, "Own avatar delete failed");

    // KeeperA uploads photo to shopA + sets cover + replaces; KeeperB denied cross-shop delete
    const shopForm = new FormData();
    shopForm.append("file", new Blob([png1], { type: "image/png" }), "cafeA.png");
    shopForm.append("shopId", shopA.id);
    shopForm.append("kind", "gallery");
    shopForm.append("altText", "Step 19 Cafe A photo");
    const upShopRes = await fetch(`${APP_URL}/api/media/shop`, {
      method: "POST",
      headers: { cookie: keeperA.cookie, origin: APP_URL },
      body: shopForm,
    });
    assert(upShopRes.status === 201 || upShopRes.status === 200);
    const upShopJson = await upShopRes.json();
    assert(upShopJson.id);

    const { data: coverOk, error: coverErr } = await keeperA.client.rpc("set_shop_cover_image", {
      target_shop: shopA.id,
      target_media: upShopJson.id,
    });
    assert(!coverErr && coverOk === true);

    const repForm = new FormData();
    repForm.append("file", new Blob([png2], { type: "image/png" }), "cafeA2.png");
    const repRes = await fetch(`${APP_URL}/api/media/shop/${upShopJson.id}`, {
      method: "PUT",
      headers: { cookie: keeperA.cookie, origin: APP_URL },
      body: repForm,
    });
    assert.equal(repRes.status, 200);

    const crossDelRes = await fetch(`${APP_URL}/api/media/shop/${upShopJson.id}`, {
      method: "DELETE",
      headers: { cookie: keeperB.cookie, origin: APP_URL },
    });
    assert.equal(crossDelRes.status, 403, "Cross-shop delete must return 403");

    const suspUploadRes = await fetch(`${APP_URL}/api/media/shop`, {
      method: "POST",
      headers: { cookie: suspendedKeeper.cookie, origin: APP_URL },
      body: shopForm,
    });
    assert.equal(suspUploadRes.status, 403, "Suspended shopkeeper must be denied shop media upload");

    // --- I. Public Website Regression (Published visible, Draft & Archived never exposed) ---
    const pubListHtml = await (await fetch(`${APP_URL}/shops?q=${encodeURIComponent(String(stamp))}`)).text();
    assert(pubListHtml.includes(shopA.name), "Published+verified shopA must appear in /shops");
    assert(!pubListHtml.includes(shopDraft.name), "Draft shop must NEVER appear in public /shops");
    assert(!pubListHtml.includes(shopArchived.name), "Archived shop must NEVER appear in public /shops");

    const pubDetailRes = await fetch(`${APP_URL}/shops/${shopA.slug}`);
    assert.equal(pubDetailRes.status, 200);
    assert((await pubDetailRes.text()).includes(`Filter Coffee ${stamp}`));

    const draftDetailRes = await fetch(`${APP_URL}/shops/${shopDraft.slug}`);
    const draftDetailHtml = await draftDetailRes.text();
    assert(!draftDetailHtml.includes(shopDraft.name), "Draft shop name must NEVER render publicly");
    assert(
      draftDetailRes.status === 404 ||
        draftDetailHtml.includes("NEXT_HTTP_ERROR_FALLBACK;404") ||
        draftDetailHtml.includes("Shop Not Found"),
      `Draft shop public detail route must render 404 not-found (got status ${draftDetailRes.status})`
    );

    const archivedDetailRes = await fetch(`${APP_URL}/shops/${shopArchived.slug}`);
    const archivedDetailHtml = await archivedDetailRes.text();
    assert(!archivedDetailHtml.includes(shopArchived.name), "Archived shop name must NEVER render publicly");
    assert(
      archivedDetailRes.status === 404 ||
        archivedDetailHtml.includes("NEXT_HTTP_ERROR_FALLBACK;404") ||
        archivedDetailHtml.includes("Shop Not Found"),
      `Archived shop public detail route must render 404 not-found (got status ${archivedDetailRes.status})`
    );
    console.log("9. Private Storage isolation and public website regression (published vs draft/archived) verified.");

    // --- J. Live Session Revocation Lifecycle (Partial -> Final -> Repeated Revocation -> Admin Dashboard Reflection) ---
    // KeeperA currently accesses both shopShared and shopA
    assert.equal((await fetch(`${APP_URL}/shopkeeper/shops/${shopShared.id}`, { headers: { cookie: keeperA.cookie } })).status, 200);
    assert.equal((await fetch(`${APP_URL}/shopkeeper/shops/${shopA.id}`, { headers: { cookie: keeperA.cookie } })).status, 200);

    // Admin revokes shopShared -> KeeperA immediately denied shopShared, shopA still works, repeated revoke fails
    const { error: rev1Err } = await adminUser.client.rpc("admin_revoke_shopkeeper_assignment", {
      target_assignment: asgnKeeperAShared.assignment_id,
      revocation_note: "Partial revocation check",
    });
    assert(!rev1Err);
    const { error: revRepeatErr } = await adminUser.client.rpc("admin_revoke_shopkeeper_assignment", {
      target_assignment: asgnKeeperAShared.assignment_id,
      revocation_note: "Duplicate revoke attempt",
    });
    assert(revRepeatErr, "Repeated revocation of already-revoked assignment must fail");

    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper/shops/${shopShared.id}`, { headers: { cookie: keeperA.cookie }, redirect: "manual" })
    );
    assert.equal(
      (await fetch(`${APP_URL}/shopkeeper/shops/${shopA.id}`, { headers: { cookie: keeperA.cookie } })).status,
      200,
      "Remaining active assignment must stay usable"
    );

    // Clean up uploaded shop image while KeeperA still has access, then revoke final assignment
    assert.equal(
      (
        await fetch(`${APP_URL}/api/media/shop/${upShopJson.id}`, {
          method: "DELETE",
          headers: { cookie: keeperA.cookie, origin: APP_URL },
        })
      ).status,
      200
    );

    // Revoke final assignment (shopA) -> /shopkeeper and /api/media/shop immediately denied, /account preserved
    const { error: rev2Err } = await adminUser.client.rpc("admin_revoke_shopkeeper_assignment", {
      target_assignment: asgnKeeperAShopA.assignment_id,
      revocation_note: "Final revocation check",
    });
    assert(!rev2Err);

    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper`, { headers: { cookie: keeperA.cookie }, redirect: "manual" })
    );
    assert.equal(
      (
        await fetch(`${APP_URL}/api/media/shop`, {
          method: "POST",
          headers: { cookie: keeperA.cookie, origin: APP_URL },
          body: shopForm,
        })
      ).status,
      403,
      "Revoked shopkeeper must be denied media upload"
    );
    assert.equal(
      (await fetch(`${APP_URL}/account`, { headers: { cookie: keeperA.cookie } })).status,
      200,
      "Ordinary /account must stay available after final revocation"
    );

    // Admin /admin/users reflects KeeperA as historical shopkeeper with "No active shop assignments"
    const usersCheckHtml = await (
      await fetch(`${APP_URL}/admin/users?q=${encodeURIComponent(keeperA.name)}`, {
        headers: { cookie: adminUser.cookie },
      })
    ).text();
    assert(usersCheckHtml.includes(keeperA.name));
    assert(usersCheckHtml.includes("No active shop assignments"));
    console.log("10. Live session revocation (partial, final, repeated, media denial, /account preservation, admin reflection) verified.");

    console.log("ALL STEP 19 INTEGRATED MULTI-USER VERIFICATION CHECKS PASSED.");
  } finally {
    killTree(child.pid);
    for (const mid of createdMailpitIds) {
      await fetch(`${MAILPIT_API}/messages`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ IDs: [mid] }),
      }).catch(() => {});
    }
    for (const iid of createdInvitationIds) {
      await adminSb.from("shopkeeper_invitations").delete().eq("id", iid);
    }
    for (const uid of createdUserIds) {
      await adminSb
        .from("shopkeeper_admin_events")
        .delete()
        .or(`actor_id.eq.${uid},target_user_id.eq.${uid}`);
      await adminSb.from("shopkeeper_access_requests").delete().eq("requester_id", uid);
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
      await adminSb.from("shopkeeper_admin_events").delete().eq("shop_id", sid);
      await adminSb.from("shopkeeper_access_requests").delete().eq("shop_id", sid);
      await adminSb.from("shopkeeper_assignments").delete().eq("shop_id", sid);
      const { error: delShopErr } = await adminSb.from("shops").delete().eq("id", sid);
      if (delShopErr) console.error(`Shop cleanup error (${sid}):`, delShopErr.message);
    }
    for (const uid of createdUserIds) {
      await adminSb.auth.admin.deleteUser(uid).catch(() => {});
    }
    console.log("11. All Step 19 temporary fixtures, Storage objects, and Mailpit messages cleaned up.");
  }
}

run().catch((err) => {
  console.error("STEP 19 INTEGRATED VERIFICATION FAILED:", err);
  process.exit(1);
});
