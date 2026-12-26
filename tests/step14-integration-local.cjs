/**
 * Step 14 Local Integration Verification Suite
 * Runs against local Supabase (127.0.0.1:54321) and a temporary Next.js dev
 * server (127.0.0.1:3014). Cleans up all temporary users, shops, and requests.
 */
const assert = require("node:assert/strict");
const { execSync, spawn } = require("node:child_process");
const { createClient } = require("@supabase/supabase-js");

const PORT = 3014;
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
      const res = await fetch(`${url}/shopkeeper-request`, {
        redirect: "manual",
      });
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
  const stamp = Date.now();
  const emailA = `step14-a-${stamp}@gmail.com`;
  const emailB = `step14-b-${stamp}@example.org`;
  const password = "CampusConnect!2026#Test";

  try {
    await waitForServer(APP_URL);
    console.log("1. Local Next.js server ready.");

    // 1. Anonymous onboarding page + protected /account/shopkeeper-requests
    const anonOnboarding = await fetch(`${APP_URL}/shopkeeper-request`);
    assert.equal(anonOnboarding.status, 200);
    const onboardingHtml = await anonOnboarding.text();
    assert(onboardingHtml.includes("Bring Your Campus Shop Online."));
    assert(onboardingHtml.includes("/register?next=%2Fshopkeeper-request"));
    assert(onboardingHtml.includes("/login?next=%2Fshopkeeper-request"));

    const anonReqs = await fetch(`${APP_URL}/account/shopkeeper-requests`, {
      redirect: "manual",
    });
    assert.equal(anonReqs.status, 307);
    assert((anonReqs.headers.get("location") || "").includes("/login"));
    console.log("2. Anonymous onboarding and protected request history verified.");

    // 2. Seed 1 published+verified shop and 1 draft shop locally
    const { data: pubShop, error: pubErr } = await admin
      .from("shops")
      .insert({
        name: `Step14 Public Cafe ${stamp}`,
        slug: `step14-public-cafe-${stamp}`,
        shop_type: "cafe-canteen",
        catalog_mode: "menu",
        publication_status: "published",
        verification_status: "verified",
      })
      .select("id, name")
      .single();
    assert(!pubErr && pubShop, `Failed to seed public shop: ${pubErr?.message}`);
    createdShopIds.push(pubShop.id);

    const { data: draftShop, error: draftErr } = await admin
      .from("shops")
      .insert({
        name: `Step14 Draft Hidden ${stamp}`,
        slug: `step14-draft-hidden-${stamp}`,
        shop_type: "retail-store",
        catalog_mode: "products",
        publication_status: "draft",
        verification_status: "unverified",
      })
      .select("id, name")
      .single();
    assert(!draftErr && draftShop, `Failed to seed draft shop: ${draftErr?.message}`);
    createdShopIds.push(draftShop.id);

    // 3. Register User A (non-institutional email) and User B
    const { data: signUpA, error: errA } = await anon.auth.signUp({
      email: emailA,
      password,
      options: { data: { full_name: "Step14 Applicant A" } },
    });
    assert(!errA && signUpA.user, `SignUp A failed: ${errA?.message}`);
    createdUserIds.push(signUpA.user.id);
    await admin.auth.admin.updateUserById(signUpA.user.id, {
      email_confirm: true,
    });

    const { data: createdB, error: errB } = await admin.auth.admin.createUser({
      email: emailB,
      password,
      email_confirm: true,
      user_metadata: { full_name: "Step14 User B" },
    });
    assert(!errB && createdB.user, `Create B failed: ${errB?.message}`);
    createdUserIds.push(createdB.user.id);

    const clientA = createClient(sb.url, sb.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: loginA } = await clientA.auth.signInWithPassword({
      email: emailA,
      password,
    });
    assert(loginA.session, "Login A failed");
    const cookieA = buildSupabaseAuthCookie(sb.url, loginA.session);

    const clientB = createClient(sb.url, sb.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: loginB } = await clientB.auth.signInWithPassword({
      email: emailB,
      password,
    });
    assert(loginB.session, "Login B failed");
    const cookieB = buildSupabaseAuthCookie(sb.url, loginB.session);

    // 4. Signed-in User A sees public shop on /shopkeeper-request and NEVER sees draft shop
    const authOnboarding = await fetch(`${APP_URL}/shopkeeper-request`, {
      headers: { cookie: cookieA },
    });
    assert.equal(authOnboarding.status, 200);
    const authOnboardingHtml = await authOnboarding.text();
    assert(authOnboardingHtml.includes(pubShop.name), "Public shop should appear in selector");
    assert(!authOnboardingHtml.includes(draftShop.name), "Draft shop must NOT be exposed");
    console.log("3. Public shop discovery and draft-shop privacy verified.");

    // 5. Submit valid existing-shop request & verify pending state, no role/assignment grant, duplicate blocked
    const { data: reqExisting, error: reqExistErr } = await clientA
      .from("shopkeeper_access_requests")
      .insert({
        requester_id: signUpA.user.id,
        shop_id: pubShop.id,
        proposed_shop_name: null,
        message: "Relationship: Owner\n\nI operate this campus cafe.",
      })
      .select("id, request_status, reviewed_by, reviewed_at, rejection_reason")
      .single();
    assert(!reqExistErr && reqExisting, `Existing-shop insert failed: ${reqExistErr?.message}`);
    assert.equal(reqExisting.request_status, "pending");
    assert.equal(reqExisting.reviewed_by, null);
    assert.equal(reqExisting.reviewed_at, null);
    assert.equal(reqExisting.rejection_reason, null);

    // Duplicate pending request for same shop -> 23505
    const { error: dupShopErr } = await clientA
      .from("shopkeeper_access_requests")
      .insert({
        requester_id: signUpA.user.id,
        shop_id: pubShop.id,
        proposed_shop_name: null,
        message: "Duplicate request attempt.",
      });
    assert.equal(dupShopErr?.code, "23505", "Duplicate pending shop request must fail with 23505");

    // 6. Submit valid proposed new-shop request & verify no shop created, case-insensitive duplicate blocked
    const proposedName = `Step14 Tea Corner ${stamp}`;
    const { data: reqNew, error: reqNewErr } = await clientA
      .from("shopkeeper_access_requests")
      .insert({
        requester_id: signUpA.user.id,
        shop_id: null,
        proposed_shop_name: proposedName,
        message: "Near main academic building, open 8 AM - 9 PM.",
      })
      .select("id, request_status")
      .single();
    assert(!reqNewErr && reqNew, `New-shop insert failed: ${reqNewErr?.message}`);
    assert.equal(reqNew.request_status, "pending");

    // Duplicate pending proposed name (case-insensitive) -> 23505
    const { error: dupNameErr } = await clientA
      .from("shopkeeper_access_requests")
      .insert({
        requester_id: signUpA.user.id,
        shop_id: null,
        proposed_shop_name: `  ${proposedName.toLowerCase()}  `,
        message: "Duplicate proposed shop name.",
      });
    assert.equal(dupNameErr?.code, "23505", "Duplicate pending proposed name must fail with 23505");

    // Verify no official shop created from proposed request, no role promotion, no assignment
    const { data: createdShopCheck } = await admin
      .from("shops")
      .select("id")
      .eq("name", proposedName);
    assert.equal(createdShopCheck.length, 0, "Proposed request must not create an official shop");

    const { data: profA } = await admin
      .from("profiles")
      .select("role, account_status")
      .eq("id", signUpA.user.id)
      .single();
    assert.equal(profA.role, "student", "Request submission must not promote role");

    const { data: assignA } = await admin
      .from("shopkeeper_assignments")
      .select("id")
      .eq("user_id", signUpA.user.id);
    assert.equal(assignA.length, 0, "Request submission must not create assignments");
    console.log("4. Existing-shop, new-shop, duplicate rejection, and zero-privilege-grant verified.");

    // 7. Security checks: impersonation, self-approval, reviewer injection, suspension, cross-user privacy, pending /shopkeeper denial
    const { error: impErr } = await clientA
      .from("shopkeeper_access_requests")
      .insert({
        requester_id: createdB.user.id,
        shop_id: null,
        proposed_shop_name: "Impersonated Shop",
        message: "Attempting impersonation.",
      });
    assert(impErr, "Requester impersonation must be denied");

    const { error: approveErr } = await clientA
      .from("shopkeeper_access_requests")
      .insert({
        requester_id: signUpA.user.id,
        shop_id: null,
        proposed_shop_name: "Self Approved Shop",
        message: "Attempting self approval.",
        request_status: "approved",
      });
    assert(approveErr, "Client-supplied approval status must be denied");

    const { error: reviewerErr } = await clientA
      .from("shopkeeper_access_requests")
      .insert({
        requester_id: signUpA.user.id,
        shop_id: null,
        proposed_shop_name: "Reviewer Injected Shop",
        message: "Attempting reviewer injection.",
        reviewed_by: signUpA.user.id,
      });
    assert(reviewerErr, "Reviewer manipulation must be denied");

    // Suspended user insert denied
    await admin
      .from("profiles")
      .update({ account_status: "suspended" })
      .eq("id", signUpA.user.id);
    const { error: suspInsertErr } = await clientA
      .from("shopkeeper_access_requests")
      .insert({
        requester_id: signUpA.user.id,
        shop_id: null,
        proposed_shop_name: "Suspended User Shop",
        message: "Should be blocked while suspended.",
      });
    assert(suspInsertErr, "Suspended user must be denied request submission");
    await admin
      .from("profiles")
      .update({ account_status: "active" })
      .eq("id", signUpA.user.id);

    // Cross-user privacy: User B sees 0 requests in DB and on /account/shopkeeper-requests
    const { data: bReqs } = await clientB
      .from("shopkeeper_access_requests")
      .select("id");
    assert.equal(bReqs.length, 0, "User B must not see User A's requests");

    const bReqsPage = await (
      await fetch(`${APP_URL}/account/shopkeeper-requests`, {
        headers: { cookie: cookieB },
      })
    ).text();
    assert(bReqsPage.includes("No shopkeeper requests yet"));
    assert(!bReqsPage.includes(proposedName), "User B page must not leak User A's request");

    // Pending applicant cannot enter /shopkeeper
    const pendingPortalRes = await fetch(`${APP_URL}/shopkeeper`, {
      headers: { cookie: cookieA },
      redirect: "manual",
    });
    if (pendingPortalRes.status === 307) {
      assert((pendingPortalRes.headers.get("location") || "").includes("/access-denied"));
    } else {
      const portalBody = await pendingPortalRes.text();
      assert(portalBody.includes("/access-denied"), "Pending applicant must be denied /shopkeeper");
    }
    console.log("5. Impersonation, self-approval, suspension, cross-user privacy, and /shopkeeper denial verified.");

    // 8. Request persistence & display on /account/shopkeeper-requests and /account
    const aReqsRes = await fetch(`${APP_URL}/account/shopkeeper-requests`, {
      headers: { cookie: cookieA },
    });
    assert.equal(aReqsRes.status, 200);
    assert((aReqsRes.headers.get("cache-control") || "").includes("no-store"));
    const aReqsHtml = await aReqsRes.text();
    assert(aReqsHtml.includes(pubShop.name), "Existing-shop request missing on status page");
    assert(aReqsHtml.includes(proposedName), "Proposed-shop request missing on status page");
    assert(aReqsHtml.includes("Pending review"), "Pending review label missing");

    const aAccountHtml = await (
      await fetch(`${APP_URL}/account`, { headers: { cookie: cookieA } })
    ).text();
    assert(aAccountHtml.includes("2 pending"), "Account page missing pending request summary");
    assert(aAccountHtml.includes("Campus Member"), "Account page must keep Campus Member label");
    assert(!aAccountHtml.includes("Approved shopkeeper account"), "Pending user must not be shown as approved shopkeeper");
    console.log("6. Persistence and rendering on /account and /account/shopkeeper-requests verified.");

    console.log("ALL STEP 14 LOCAL INTEGRATION CHECKS PASSED.");
  } finally {
    killTree(child.pid);
    for (const uid of createdUserIds) {
      await admin.from("shopkeeper_access_requests").delete().eq("requester_id", uid);
      await admin.auth.admin.deleteUser(uid).catch(() => {});
    }
    for (const sid of createdShopIds) {
      await admin.from("shops").delete().eq("id", sid);
    }
    console.log("7. Temporary local fixtures cleaned up.");
  }
}

run().catch((err) => {
  console.error("STEP 14 LOCAL INTEGRATION FAILED:", err);
  process.exit(1);
});
