/**
 * Step 13 Local Integration Verification Suite
 * Runs against the local Supabase stack (127.0.0.1:54321) and a temporary
 * Next.js dev server bound to 127.0.0.1:3013. Cleans up all temporary users
 * and Storage objects in `finally`.
 */
const assert = require("node:assert/strict");
const { execSync, spawn } = require("node:child_process");
const sharp = require("sharp");
const { createClient } = require("@supabase/supabase-js");

const PORT = 3013;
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
  const payload = "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
  // Chunk if > 3180 bytes to match @supabase/ssr chunking
  const chunkSize = 3180;
  if (payload.length <= chunkSize) {
    return `${cookieName}=${payload}`;
  }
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
      const res = await fetch(`${url}/register`, { redirect: "manual" });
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
  const stamp = Date.now();
  const emailA = `step13-a-${stamp}@gmail.com`;
  const emailB = `step13-b-${stamp}@example.org`;
  const password = "CampusConnect!2026#Test";

  try {
    await waitForServer(APP_URL);
    console.log("1. Local Next.js server ready.");

    // 1. Public /register, /verify-email, and unauthenticated /account redirect
    const regPage = await fetch(`${APP_URL}/register`);
    assert.equal(regPage.status, 200);
    const regHtml = await regPage.text();
    assert(regHtml.includes("Your Campus, One Account."), "Missing updated registration heading");
    assert(regHtml.includes("Own a shop on campus?"), "Missing shopkeeper distinction card");
    assert(regHtml.includes("/shopkeeper-request"), "Missing shopkeeper request link");

    const verifyPage = await fetch(`${APP_URL}/verify-email`);
    assert.equal(verifyPage.status, 200);
    const verifyHtml = await verifyPage.text();
    assert(verifyHtml.includes("Check your email"), "Missing verify-email heading");

    const anonAccount = await fetch(`${APP_URL}/account`, { redirect: "manual" });
    assert.equal(anonAccount.status, 307);
    assert((anonAccount.headers.get("location") || "").includes("/login"), "Unauth /account must redirect to /login");
    console.log("2. Public /register, /verify-email, and unauth /account redirect verified.");

    // 2. Non-institutional email registration + role injection attempt ignored
    const { data: signUpA, error: signUpErrA } = await anon.auth.signUp({
      email: emailA,
      password,
      options: {
        data: {
          full_name: "Step13 User A",
          role: "admin",
          account_status: "active",
        },
      },
    });
    assert(!signUpErrA && signUpA.user, `SignUp A failed: ${signUpErrA?.message}`);
    createdUserIds.push(signUpA.user.id);

    // Confirm email via local admin (simulates clicking confirmation link)
    await admin.auth.admin.updateUserById(signUpA.user.id, { email_confirm: true });

    const { data: profileAInit } = await admin
      .from("profiles")
      .select("id, full_name, role, account_status, avatar_storage_path")
      .eq("id", signUpA.user.id)
      .single();
    assert.equal(profileAInit.role, "student", "Privileged role injection must be ignored");
    assert.equal(profileAInit.account_status, "active");
    assert.equal(profileAInit.full_name, "Step13 User A");

    // Create User B for cross-user tests
    const { data: createdB, error: errB } = await admin.auth.admin.createUser({
      email: emailB,
      password,
      email_confirm: true,
      user_metadata: { full_name: "Step13 User B" },
    });
    assert(!errB && createdB.user, `Create B failed: ${errB?.message}`);
    createdUserIds.push(createdB.user.id);
    console.log("3. Registration, profile provisioning, and role-injection immunity verified.");

    // Sign in as User A and User B
    const clientA = createClient(sb.url, sb.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: loginA, error: loginErrA } = await clientA.auth.signInWithPassword({
      email: emailA,
      password,
    });
    assert(!loginErrA && loginA.session, "Login A failed");
    const cookieA = buildSupabaseAuthCookie(sb.url, loginA.session);

    const clientB = createClient(sb.url, sb.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: loginB, error: loginErrB } = await clientB.auth.signInWithPassword({
      email: emailB,
      password,
    });
    assert(!loginErrB && loginB.session, "Login B failed");

    // 3. Authenticated /account page displays real profile + friendly label
    const authAccount = await fetch(`${APP_URL}/account`, {
      headers: { cookie: cookieA },
      redirect: "manual",
    });
    assert.equal(authAccount.status, 200);
    assert((authAccount.headers.get("cache-control") || "").includes("no-store"));
    const accountHtml = await authAccount.text();
    assert(accountHtml.includes("Step13 User A"), "Account page missing user's real full_name");
    assert(accountHtml.includes("Campus Member"), "Account page missing friendly role label");
    assert(!/Verified NITR Student/i.test(accountHtml), "Must not present default role as Verified NITR Student");
    console.log("4. Authenticated /account rendering and no-store cache control verified.");

    // 4. Profile name editing + RLS / column-grant protection
    const { data: updatedA, error: updErrA } = await clientA
      .from("profiles")
      .update({ full_name: "Aarav Updated" })
      .eq("id", signUpA.user.id)
      .select("full_name")
      .single();
    assert(!updErrA && updatedA.full_name === "Aarav Updated", "Own name update should succeed");

    // Verify updated name appears on /account and public homepage header
    const accountAfterRename = await (await fetch(`${APP_URL}/account`, { headers: { cookie: cookieA } })).text();
    assert(accountAfterRename.includes("Aarav Updated"), "Updated name not reflected on /account");
    const homeAfterRename = await (await fetch(`${APP_URL}/`, { headers: { cookie: cookieA } })).text();
    assert(homeAfterRename.includes("Aarav Updated"), "Updated name not reflected in SiteHeader");

    // Role modification must be denied
    const { error: roleErr } = await clientA
      .from("profiles")
      .update({ role: "admin" })
      .eq("id", signUpA.user.id);
    assert(roleErr, "Role self-escalation must be denied");

    // Account status modification must be denied
    const { error: statusErr } = await clientA
      .from("profiles")
      .update({ account_status: "suspended" })
      .eq("id", signUpA.user.id);
    assert(statusErr, "Account status self-modification must be denied");

    // Cross-user profile modification must be denied (0 rows updated)
    const { data: crossUpdate } = await clientA
      .from("profiles")
      .update({ full_name: "Hijacked" })
      .eq("id", createdB.user.id)
      .select("full_name");
    assert(!crossUpdate || crossUpdate.length === 0, "Cross-user profile update must not affect User B");
    const { data: checkB } = await admin.from("profiles").select("full_name").eq("id", createdB.user.id).single();
    assert.equal(checkB.full_name, "Step13 User B");
    console.log("5. Name editing, header reflection, and RLS/column-grant protections verified.");

    // 5. Avatar upload, signed URL fetch, cross-user denial, invalid/oversized rejection, replace, suspend, delete
    const png1 = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 27, g: 67, b: 50 } },
    })
      .png()
      .toBuffer();

    const uploadForm1 = new FormData();
    uploadForm1.append("file", new Blob([png1], { type: "image/png" }), "avatar1.png");
    const uploadRes1 = await fetch(`${APP_URL}/api/media/avatar`, {
      method: "POST",
      headers: { cookie: cookieA, origin: APP_URL },
      body: uploadForm1,
    });
    assert.equal(uploadRes1.status, 200, "Valid avatar upload must succeed");

    const { data: profAfterUpload1 } = await admin
      .from("profiles")
      .select("avatar_storage_path")
      .eq("id", signUpA.user.id)
      .single();
    const firstPath = profAfterUpload1.avatar_storage_path;
    assert(firstPath && firstPath.startsWith(`users/${signUpA.user.id}/avatar/`), "Canonical avatar path missing");

    // Owner can sign and fetch WebP
    const { data: signedA } = await clientA.storage.from("campus-images").createSignedUrl(firstPath, 60);
    assert(signedA?.signedUrl, "Owner must be able to sign own avatar");
    const imgRes = await fetch(signedA.signedUrl);
    assert.equal(imgRes.status, 200);
    assert((imgRes.headers.get("content-type") || "").includes("image/webp"));

    // User B cannot sign User A's private avatar
    const { data: signedB } = await clientB.storage.from("campus-images").createSignedUrl(firstPath, 60);
    assert(!signedB?.signedUrl, "Another user must not be able to sign User A's avatar");

    // Unsupported file type rejected
    const badTypeForm = new FormData();
    badTypeForm.append("file", new Blob(["not-an-image"], { type: "text/plain" }), "note.txt");
    const badTypeRes = await fetch(`${APP_URL}/api/media/avatar`, {
      method: "POST",
      headers: { cookie: cookieA, origin: APP_URL },
      body: badTypeForm,
    });
    assert(badTypeRes.status >= 400 && badTypeRes.status < 500, "Unsupported type must be rejected");

    // Oversized file (> 2 MiB) rejected
    const oversizedBuf = Buffer.alloc(2 * 1024 * 1024 + 50000, 0x41);
    const oversizedForm = new FormData();
    oversizedForm.append("file", new Blob([oversizedBuf], { type: "image/png" }), "big.png");
    const oversizedRes = await fetch(`${APP_URL}/api/media/avatar`, {
      method: "POST",
      headers: { cookie: cookieA, origin: APP_URL },
      body: oversizedForm,
    });
    assert(oversizedRes.status >= 400 && oversizedRes.status < 500, "Oversized avatar must be rejected");

    // Replace avatar
    const png2 = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 194, g: 89, b: 43 } },
    })
      .png()
      .toBuffer();
    const uploadForm2 = new FormData();
    uploadForm2.append("file", new Blob([png2], { type: "image/png" }), "avatar2.png");
    const uploadRes2 = await fetch(`${APP_URL}/api/media/avatar`, {
      method: "POST",
      headers: { cookie: cookieA, origin: APP_URL },
      body: uploadForm2,
    });
    assert.equal(uploadRes2.status, 200, "Avatar replacement must succeed");
    const { data: profAfterUpload2 } = await admin
      .from("profiles")
      .select("avatar_storage_path")
      .eq("id", signUpA.user.id)
      .single();
    assert(profAfterUpload2.avatar_storage_path !== firstPath, "Replaced avatar should have new object path");

    // Suspended account upload denial & /account access denial
    await admin.from("profiles").update({ account_status: "suspended" }).eq("id", signUpA.user.id);
    const suspUploadForm = new FormData();
    suspUploadForm.append("file", new Blob([png1], { type: "image/png" }), "susp.png");
    const suspUploadRes = await fetch(`${APP_URL}/api/media/avatar`, {
      method: "POST",
      headers: { cookie: cookieA, origin: APP_URL },
      body: suspUploadForm,
    });
    assert(
      suspUploadRes.status === 401 || suspUploadRes.status === 403,
      `Suspended account must be denied avatar upload (got ${suspUploadRes.status})`
    );
    const suspAccountRes = await fetch(`${APP_URL}/account`, {
      headers: { cookie: cookieA },
      redirect: "manual",
    });
    if (suspAccountRes.status === 307) {
      assert((suspAccountRes.headers.get("location") || "").includes("/access-denied"));
    } else {
      const suspBody = await suspAccountRes.text();
      assert(
        suspBody.includes("/access-denied"),
        `Suspended /account must redirect to /access-denied (got status ${suspAccountRes.status})`
      );
      assert(
        !suspBody.includes("Aarav Updated"),
        "Suspended /account response must not leak profile data"
      );
    }

    // Restore active and delete avatar
    await admin.from("profiles").update({ account_status: "active" }).eq("id", signUpA.user.id);
    const delRes = await fetch(`${APP_URL}/api/media/avatar`, {
      method: "DELETE",
      headers: { cookie: cookieA, origin: APP_URL },
    });
    assert.equal(delRes.status, 200, "Avatar deletion must succeed");
    const { data: profAfterDel } = await admin
      .from("profiles")
      .select("avatar_storage_path")
      .eq("id", signUpA.user.id)
      .single();
    assert.equal(profAfterDel.avatar_storage_path, null);
    console.log("6. Avatar upload, signed URL, isolation, validation, replacement, suspension, and deletion verified.");

    console.log("ALL STEP 13 LOCAL INTEGRATION CHECKS PASSED.");
  } finally {
    killTree(child.pid);
    for (const uid of createdUserIds) {
      try {
        const { data: objects } = await admin.storage.from("campus-images").list(`users/${uid}/avatar`);
        if (objects && objects.length > 0) {
          await admin.storage
            .from("campus-images")
            .remove(objects.map((o) => `users/${uid}/avatar/${o.name}`));
        }
      } catch {
        // ignore
      }
      await admin.auth.admin.deleteUser(uid).catch(() => {});
    }
    console.log("7. Temporary local fixtures cleaned up.");
  }
}

run().catch((err) => {
  console.error("STEP 13 LOCAL INTEGRATION FAILED:", err);
  process.exit(1);
});
