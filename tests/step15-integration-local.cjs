/**
 * Step 15 Local Integration Verification Suite
 * Runs against local Supabase (127.0.0.1:54321), local Mailpit (127.0.0.1:54324),
 * and a temporary Next.js dev server (127.0.0.1:3015).
 * Cleans up all temporary users, invitations, and Mailpit messages.
 */
const assert = require("node:assert/strict");
const { execSync, spawn } = require("node:child_process");
const { createClient } = require("@supabase/supabase-js");

const PORT = 3015;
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
      const res = await fetch(`${url}/accept-invite`, { redirect: "manual" });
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
  const createdInvitationIds = [];
  const stamp = Date.now();
  const password = "CampusConnect!2026#Test";

  const adminEmail = `step15-admin-${stamp}@example.com`;
  const studentEmail = `step15-student-${stamp}@example.com`;
  const shopkeeperEmail = `step15-keeper-${stamp}@example.com`;
  const invitedEmail = `step15-invited-${stamp}@example.com`;

  try {
    await waitForServer(APP_URL);
    console.log("1. Local Next.js server ready.");

    // Create local fixtures: active admin, ordinary student, shopkeeper
    const { data: uAdmin } = await admin.auth.admin.createUser({
      email: adminEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: "Step15 Admin" },
    });
    createdUserIds.push(uAdmin.user.id);
    await admin.from("profiles").update({ role: "admin" }).eq("id", uAdmin.user.id);

    const { data: uStudent } = await admin.auth.admin.createUser({
      email: studentEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: "Step15 Student" },
    });
    createdUserIds.push(uStudent.user.id);

    const { data: uKeeper } = await admin.auth.admin.createUser({
      email: shopkeeperEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: "Step15 Shopkeeper" },
    });
    createdUserIds.push(uKeeper.user.id);
    await admin.from("profiles").update({ role: "shopkeeper" }).eq("id", uKeeper.user.id);

    // Sign in each role
    const signInAs = async (email) => {
      const c = createClient(sb.url, sb.anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data, error } = await c.auth.signInWithPassword({ email, password });
      assert(!error && data.session, `Sign in failed for ${email}`);
      return { client: c, cookie: buildSupabaseAuthCookie(sb.url, data.session) };
    };

    const adminAuth = await signInAs(adminEmail);
    const studentAuth = await signInAs(studentEmail);
    const keeperAuth = await signInAs(shopkeeperEmail);

    // 2. Authorization checks on /admin/shopkeepers/invite
    const anonInvitePage = await fetch(`${APP_URL}/admin/shopkeepers/invite`, {
      redirect: "manual",
    });
    assert.equal(anonInvitePage.status, 307);
    assert((anonInvitePage.headers.get("location") || "").includes("/login"));

    await assertDeniedRedirect(
      await fetch(`${APP_URL}/admin/shopkeepers/invite`, {
        headers: { cookie: studentAuth.cookie },
        redirect: "manual",
      })
    );
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/admin/shopkeepers/invite`, {
        headers: { cookie: keeperAuth.cookie },
        redirect: "manual",
      })
    );

    // Suspended admin denied
    await admin.from("profiles").update({ account_status: "suspended" }).eq("id", uAdmin.user.id);
    await assertDeniedRedirect(
      await fetch(`${APP_URL}/admin/shopkeepers/invite`, {
        headers: { cookie: adminAuth.cookie },
        redirect: "manual",
      })
    );
    // Suspended admin also denied RLS insert on shopkeeper_invitations
    const { error: suspInsErr } = await adminAuth.client
      .from("shopkeeper_invitations")
      .insert({
        recipient_email: invitedEmail,
        recipient_name: "Blocked",
        invited_by: uAdmin.user.id,
        consent_confirmed: true,
      });
    assert(suspInsErr, "Suspended admin must be denied invitation insert by RLS");
    await admin.from("profiles").update({ account_status: "active" }).eq("id", uAdmin.user.id);

    // Active admin allowed
    const activeAdminPage = await fetch(`${APP_URL}/admin/shopkeepers/invite`, {
      headers: { cookie: adminAuth.cookie },
    });
    assert.equal(activeAdminPage.status, 200);
    assert((activeAdminPage.headers.get("cache-control") || "").includes("no-store"));
    const adminHtml = await activeAdminPage.text();
    assert(adminHtml.includes("Invite a Shopkeeper"));
    console.log("2. Administrator authorization and suspended-admin denial verified.");

    // 3. RLS privacy on shopkeeper_invitations for student & shopkeeper
    const { error: stuInsErr } = await studentAuth.client
      .from("shopkeeper_invitations")
      .insert({
        recipient_email: invitedEmail,
        recipient_name: "Unauthorized",
        invited_by: uStudent.user.id,
        consent_confirmed: true,
      });
    assert(stuInsErr, "Ordinary student must be denied invitation insert");

    const { error: keepInsErr } = await keeperAuth.client
      .from("shopkeeper_invitations")
      .insert({
        recipient_email: invitedEmail,
        recipient_name: "Unauthorized",
        invited_by: uKeeper.user.id,
        consent_confirmed: true,
      });
    assert(keepInsErr, "Shopkeeper must be denied invitation insert");

    // 4. Genuine local invitation + Mailpit delivery + duplicate block + permission isolation
    const { data: reserved, error: resErr } = await adminAuth.client
      .from("shopkeeper_invitations")
      .insert({
        recipient_email: invitedEmail,
        recipient_name: "Invited Campus Vendor",
        invited_by: uAdmin.user.id,
        consent_confirmed: true,
        onboarding_note: "Near SAC plaza",
      })
      .select("id")
      .single();
    assert(!resErr && reserved?.id, `Admin reserve failed: ${resErr?.message}`);
    createdInvitationIds.push(reserved.id);

    // Duplicate active invitation blocked by unique partial index (23505)
    const { error: dupInvErr } = await adminAuth.client
      .from("shopkeeper_invitations")
      .insert({
        recipient_email: invitedEmail,
        recipient_name: "Duplicate",
        invited_by: uAdmin.user.id,
        consent_confirmed: true,
      });
    assert.equal(dupInvErr?.code, "23505", "Duplicate active invitation must fail with 23505");

    // Send genuine Supabase Auth invitation email to local Mailpit
    const { data: invData, error: invErr } = await admin.auth.admin.inviteUserByEmail(
      invitedEmail,
      {
        data: { full_name: "Invited Campus Vendor" },
        redirectTo: `${APP_URL}/auth/invite`,
      }
    );
    assert(!invErr && invData.user, `inviteUserByEmail failed: ${invErr?.message}`);
    createdUserIds.push(invData.user.id);

    // Update tracking record to 'sent'
    const nowIso = new Date().toISOString();
    const expIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const { error: updSentErr } = await adminAuth.client
      .from("shopkeeper_invitations")
      .update({
        status: "sent",
        auth_user_id: invData.user.id,
        sent_at: nowIso,
        expires_at: expIso,
      })
      .eq("id", reserved.id);
    assert(!updSentErr, `Update sent failed: ${updSentErr?.message}`);

    // Verify Mailpit actually received the invitation email
    const mailRes = await fetch(`${MAILPIT_API}/messages`);
    assert.equal(mailRes.status, 200);
    const mailJson = await mailRes.json();
    const matchingMsg = (mailJson.messages || []).find((m) =>
      (m.To || []).some((t) => (t.Address || "").toLowerCase() === invitedEmail)
    );
    assert(matchingMsg, "Invitation email was not delivered to local Mailpit inbox");

    // Verify student & shopkeeper STILL see 0 rows in shopkeeper_invitations
    const { data: stuRows } = await studentAuth.client.from("shopkeeper_invitations").select("id");
    assert.equal(stuRows.length, 0, "Student must not read invitation records");
    const { data: keepRows } = await keeperAuth.client.from("shopkeeper_invitations").select("id");
    assert.equal(keepRows.length, 0, "Shopkeeper must not read invitation records");

    // Verify invited user has least-privileged 'student' role and 0 shopkeeper_assignments
    const { data: invProf } = await admin
      .from("profiles")
      .select("role, account_status, full_name")
      .eq("id", invData.user.id)
      .single();
    assert.equal(invProf.role, "student", "Invited user must start with least-privileged student role");
    assert.equal(invProf.account_status, "active");
    assert.equal(invProf.full_name, "Invited Campus Vendor");

    const { data: invAssign } = await admin
      .from("shopkeeper_assignments")
      .select("id")
      .eq("user_id", invData.user.id);
    assert.equal(invAssign.length, 0, "Invitation must not create shopkeeper_assignments");
    console.log("3. Local Auth invite, Mailpit delivery, duplicate block, and least-privilege profile verified.");

    // 5. Existing-account handling: inviting existing studentEmail must fail without mutating account
    const { error: existingInviteErr } = await admin.auth.admin.inviteUserByEmail(
      studentEmail,
      {
        data: { full_name: "Should Not Overwrite" },
        redirectTo: `${APP_URL}/auth/invite`,
      }
    );
    assert(existingInviteErr, "Inviting an existing email must return an error, not duplicate");
    const { data: studentProfAfter } = await admin
      .from("profiles")
      .select("full_name, role, account_status")
      .eq("id", uStudent.user.id)
      .single();
    assert.equal(studentProfAfter.full_name, "Step15 Student", "Existing profile must remain untouched");
    assert.equal(studentProfAfter.role, "student");

    // 6. Genuine Mailpit invitation acceptance: parse real link, verify via /auth/invite, establish password, activate
    const msgDetailRes = await fetch(`${MAILPIT_API}/message/${matchingMsg.ID}`);
    assert.equal(msgDetailRes.status, 200);
    const msgDetail = await msgDetailRes.json();
    const rawBody = `${msgDetail.HTML || ""}\n${msgDetail.Text || ""}`;
    const linkMatch = rawBody.match(/https?:\/\/127\.0\.0\.1:54321\/auth\/v1\/verify[^\s"'<>]+/i);
    assert(linkMatch, "Could not find Supabase Auth verify link in Mailpit invitation email");
    const verifyUrl = linkMatch[0].replace(/&amp;/g, "&");

    // Follow GoTrue /auth/v1/verify (manual redirect to inspect real redirect URL)
    const verifyRes = await fetch(verifyUrl, { redirect: "manual" });
    assert(
      verifyRes.status === 302 || verifyRes.status === 303,
      `Expected GoTrue redirect from verify link, got ${verifyRes.status}`
    );
    const redirectLocation = verifyRes.headers.get("location") || "";
    assert(
      redirectLocation.includes("/auth/invite"),
      `Expected redirect to /auth/invite, got ${redirectLocation}`
    );

    const parsedRedirect = new URL(redirectLocation);
    let inviteCookies = "";
    let recipientClient;

    if (parsedRedirect.hash && parsedRedirect.hash.includes("access_token=")) {
      const hashParams = new URLSearchParams(parsedRedirect.hash.replace(/^#/, ""));
      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");
      assert(accessToken && refreshToken, "Missing tokens in GoTrue invite redirect hash");

      // Exercise genuine same-origin POST /auth/invite (verifies user.invited_at + has_active_shopkeeper_invitation)
      const postInviteRes = await fetch(`${APP_URL}/auth/invite`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: APP_URL,
        },
        body: JSON.stringify({ accessToken, refreshToken }),
      });
      assert.equal(postInviteRes.status, 200, "POST /auth/invite must succeed for genuine invited recipient");
      const setCookies = postInviteRes.headers.getSetCookie ? postInviteRes.headers.getSetCookie() : [];
      inviteCookies = setCookies.map((c) => c.split(";")[0]).join("; ");
      assert(
        inviteCookies.includes(`nitr_invite_session=${invData.user.id}`),
        "nitr_invite_session cookie must be bound to the verified recipient's user ID"
      );

      recipientClient = createClient(sb.url, sb.anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { error: setSessErr } = await recipientClient.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      assert(!setSessErr, `Recipient setSession failed: ${setSessErr?.message}`);
    } else {
      // Follow GET /auth/invite?code=... or ?token_hash=...
      const getInviteRes = await fetch(redirectLocation, { redirect: "manual" });
      assert(getInviteRes.status === 307 || getInviteRes.status === 302);
      const setCookies = getInviteRes.headers.getSetCookie ? getInviteRes.headers.getSetCookie() : [];
      inviteCookies = setCookies.map((c) => c.split(";")[0]).join("; ");
      assert(
        inviteCookies.includes(`nitr_invite_session=${invData.user.id}`),
        "GET /auth/invite must bind nitr_invite_session to the verified recipient's user ID"
      );
      recipientClient = createClient(sb.url, sb.anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
    }

    // Genuine /accept-invite renders enabled form (no invalid-link alert)
    const acceptPageRes = await fetch(`${APP_URL}/accept-invite`, {
      headers: { cookie: inviteCookies },
    });
    assert.equal(acceptPageRes.status, 200);
    const acceptPageHtml = await acceptPageRes.text();
    assert(acceptPageHtml.includes("Complete your account setup"));
    assert(!acceptPageHtml.includes("Open the invitation link from your email"));

    // Security check: ordinary student forging nitr_invite_session=<student.id> MUST fail /accept-invite and RPC
    const forgedAcceptRes = await fetch(`${APP_URL}/accept-invite`, {
      headers: {
        cookie: `${studentAuth.cookie}; nitr_invite_session=${uStudent.user.id}`,
      },
    });
    const forgedAcceptHtml = await forgedAcceptRes.text();
    assert(
      forgedAcceptHtml.includes("Open the invitation link from your email"),
      "Forged nitr_invite_session on ordinary account must NOT unlock /accept-invite"
    );
    const { data: studentHasInv } = await studentAuth.client.rpc("has_active_shopkeeper_invitation");
    assert.equal(studentHasInv, false, "Ordinary student must fail has_active_shopkeeper_invitation");

    // Genuine invited recipient verifies active invite RPC, sets their own password, and marks activated
    const { data: recipientHasInv } = await recipientClient.rpc("has_active_shopkeeper_invitation");
    assert.equal(recipientHasInv, true, "Genuine invited recipient must pass has_active_shopkeeper_invitation");

    const recipientChosenPassword = "VendorOwnPassword!2026#Secure";
    const { error: setPwErr } = await recipientClient.auth.updateUser({
      password: recipientChosenPassword,
    });
    assert(!setPwErr, `Recipient password establishment failed: ${setPwErr?.message}`);

    // Another user calling mark_own_shopkeeper_invitation_activated affects 0 rows
    const { data: otherAct } = await studentAuth.client.rpc(
      "mark_own_shopkeeper_invitation_activated"
    );
    assert.equal(otherAct, false);

    // Invited user transitions ONLY their own row to 'activated'
    const { data: ownAct, error: ownActErr } = await recipientClient.rpc(
      "mark_own_shopkeeper_invitation_activated"
    );
    assert(!ownActErr && ownAct === true, "Invited user activation RPC should succeed");

    // Replay check: after activation, has_active_shopkeeper_invitation() returns false
    const { data: replayHasInv } = await recipientClient.rpc("has_active_shopkeeper_invitation");
    assert.equal(replayHasInv, false, "Activated invitation must NOT be replayable");

    const { data: invAfterAct } = await admin
      .from("shopkeeper_invitations")
      .select("status, activated_at")
      .eq("id", reserved.id)
      .single();
    assert.equal(invAfterAct.status, "activated");
    assert(invAfterAct.activated_at, "activated_at should be recorded");

    // Verify recipient can sign in cleanly with their newly established password
    const freshClient = createClient(sb.url, sb.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: freshLogin, error: freshLoginErr } = await freshClient.auth.signInWithPassword({
      email: invitedEmail,
      password: recipientChosenPassword,
    });
    assert(!freshLoginErr && freshLogin.session, "Recipient must be able to sign in with established password");
    const invitedCookie = buildSupabaseAuthCookie(sb.url, freshLogin.session);

    // /account?welcome=invited succeeds with Campus Member label; /shopkeeper still denied
    const welcomeAccRes = await fetch(`${APP_URL}/account?welcome=invited`, {
      headers: { cookie: invitedCookie },
    });
    assert.equal(welcomeAccRes.status, 200);
    const welcomeAccHtml = await welcomeAccRes.text();
    assert(welcomeAccHtml.includes("Your Campus Connect account is ready."));
    assert(welcomeAccHtml.includes("Campus Member"));

    await assertDeniedRedirect(
      await fetch(`${APP_URL}/shopkeeper`, {
        headers: { cookie: invitedCookie },
        redirect: "manual",
      })
    );

    // Invalid/expired /accept-invite handling
    const invalidAccept = await fetch(`${APP_URL}/accept-invite?error=link_invalid`);
    assert.equal(invalidAccept.status, 200);
    const invalidAcceptHtml = await invalidAccept.text();
    assert(invalidAcceptHtml.includes("invalid or has expired"));
    console.log("4. Genuine Mailpit invite link, password establishment, activation, replay prevention, and /shopkeeper denial verified.");

    console.log("ALL STEP 15 LOCAL INTEGRATION CHECKS PASSED.");
  } finally {
    killTree(child.pid);
    for (const invId of createdInvitationIds) {
      await admin.from("shopkeeper_invitations").delete().eq("id", invId);
    }
    for (const uid of createdUserIds) {
      await admin.from("shopkeeper_invitations").delete().eq("invited_by", uid);
      await admin.auth.admin.deleteUser(uid).catch(() => {});
    }
    try {
      await fetch(`${MAILPIT_API}/messages`, { method: "DELETE" });
    } catch {
      // ignore
    }
    console.log("5. Temporary local users, invitations, and Mailpit messages cleaned up.");
  }
}

run().catch((err) => {
  console.error("STEP 15 LOCAL INTEGRATION FAILED:", err);
  process.exit(1);
});
