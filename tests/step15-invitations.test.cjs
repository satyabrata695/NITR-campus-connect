const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(relative, mocks = {}) {
  const code = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, "..", relative), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }
  ).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", code)(
    (id) => (Object.hasOwn(mocks, id) ? mocks[id] : require(id)),
    mod,
    mod.exports
  );
  return mod.exports;
}

const permissions = load("src/features/authorization/permissions.ts");
const validation = load("src/features/admin/lib/invitation-validation.ts");
const { inviteShopkeeperCore } = load(
  "src/features/admin/lib/invite-shopkeeper-core.ts",
  {
    "@/features/authorization/permissions": permissions,
    "./invitation-validation": validation,
  }
);

function form(values) {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
}

const ADMIN_CTX = {
  user_id: "admin-1",
  role: "admin",
  account_status: "active",
  assignments: [],
};

test("shopkeeperInviteSchema validates name, email, consent, and note limits", () => {
  const ok = validation.shopkeeperInviteSchema.safeParse({
    fullName: "  Ramesh Kumar ",
    email: " RAMESH@EXAMPLE.COM ",
    onboardingNote: "Near SAC",
    consentConfirmed: true,
  });
  assert.equal(ok.success, true);
  assert.equal(ok.data.fullName, "Ramesh Kumar");
  assert.equal(ok.data.email, "ramesh@example.com");

  assert.equal(
    validation.shopkeeperInviteSchema.safeParse({
      fullName: "Ramesh",
      email: "ramesh@example.com",
      consentConfirmed: false,
    }).success,
    false
  );
  assert.equal(
    validation.shopkeeperInviteSchema.safeParse({
      fullName: " ",
      email: "ramesh@example.com",
      consentConfirmed: true,
    }).success,
    false
  );
  assert.equal(
    validation.shopkeeperInviteSchema.safeParse({
      fullName: "Ramesh",
      email: "not-an-email",
      consentConfirmed: true,
    }).success,
    false
  );
});

test("inviteShopkeeperCore denies unauthenticated, student, shopkeeper, and suspended admin callers", async () => {
  const validForm = () =>
    form({
      fullName: "Ramesh Kumar",
      email: "ramesh@example.com",
      consentConfirmed: "true",
    });

  let reserveCalled = false;
  let inviteCalled = false;
  const baseDeps = {
    isAuthorizationReady: () => true,
    reserveInvitation: async () => {
      reserveCalled = true;
      return { id: "inv-1" };
    },
    sendAuthInvite: async () => {
      inviteCalled = true;
      return { authUserId: "u-1" };
    },
    markInvitationSent: async () => ({ updated: true }),
    markInvitationExisting: async () => {},
    markInvitationFailed: async () => {},
    revalidate: () => {},
  };

  for (const [user, ctx] of [
    [null, null],
    [{ id: "s-1" }, { user_id: "s-1", role: "student", account_status: "active", assignments: [] }],
    [{ id: "k-1" }, { user_id: "k-1", role: "shopkeeper", account_status: "active", assignments: [] }],
    [{ id: "a-1" }, { user_id: "a-1", role: "admin", account_status: "suspended", assignments: [] }],
  ]) {
    const res = await inviteShopkeeperCore(validForm(), {
      ...baseDeps,
      getUser: async () => user,
      getAuthorizationContext: async () => ctx,
    });
    assert.equal(res.ok, false);
  }
  assert.equal(reserveCalled, false);
  assert.equal(inviteCalled, false);
});

test("inviteShopkeeperCore sends only email/fullName, blocks duplicates, and handles existing accounts & failures", async () => {
  const sentPayloads = [];
  let sentMarked = false;
  const okRes = await inviteShopkeeperCore(
    form({
      fullName: "  Meera Patel ",
      email: "MEERA@EXAMPLE.COM",
      onboardingNote: "Main gate stationery",
      consentConfirmed: "true",
      role: "shopkeeper",
      shopId: "11111111-2222-4333-8444-555555555555",
    }),
    {
      getUser: async () => ({ id: "admin-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => ADMIN_CTX,
      reserveInvitation: async () => ({ id: "inv-100" }),
      sendAuthInvite: async (payload) => {
        sentPayloads.push(payload);
        return { authUserId: "auth-u-1" };
      },
      markInvitationSent: async () => {
        sentMarked = true;
        return { updated: true };
      },
      markInvitationExisting: async () => {},
      markInvitationFailed: async () => {},
      revalidate: () => {},
    }
  );
  assert.equal(okRes.ok, true);
  assert.equal(okRes.outcome, "sent");
  assert.equal(sentMarked, true);
  assert.deepEqual(sentPayloads, [
    { email: "meera@example.com", fullName: "Meera Patel" },
  ]);

  // Duplicate active invitation -> 23505 before calling Auth
  let authCalledOnDup = false;
  const dupRes = await inviteShopkeeperCore(
    form({
      fullName: "Meera Patel",
      email: "meera@example.com",
      consentConfirmed: "true",
    }),
    {
      getUser: async () => ({ id: "admin-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => ADMIN_CTX,
      reserveInvitation: async () => ({ error: true, errorCode: "23505" }),
      sendAuthInvite: async () => {
        authCalledOnDup = true;
        return { authUserId: "x" };
      },
      markInvitationSent: async () => ({ updated: true }),
      markInvitationExisting: async () => {},
      markInvitationFailed: async () => {},
      revalidate: () => {},
    }
  );
  assert.equal(dupRes.ok, false);
  assert.equal(dupRes.duplicate, true);
  assert.equal(authCalledOnDup, false);

  // Existing account -> marked existing_account, returns ok + existing_account outcome
  let markedExisting = false;
  const existingRes = await inviteShopkeeperCore(
    form({
      fullName: "Existing User",
      email: "existing@example.com",
      consentConfirmed: "true",
    }),
    {
      getUser: async () => ({ id: "admin-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => ADMIN_CTX,
      reserveInvitation: async () => ({ id: "inv-101" }),
      sendAuthInvite: async () => ({
        error: {
          status: 422,
          code: "email_exists",
          message: "A user with this email address has already been registered",
        },
      }),
      markInvitationSent: async () => ({ updated: true }),
      markInvitationExisting: async () => {
        markedExisting = true;
      },
      markInvitationFailed: async () => {},
      revalidate: () => {},
    }
  );
  assert.equal(existingRes.ok, true);
  assert.equal(existingRes.outcome, "existing_account");
  assert.equal(markedExisting, true);

  // Provider rate limit -> marked failed with sanitized code
  let failCode = null;
  const failRes = await inviteShopkeeperCore(
    form({
      fullName: "Rate Limited",
      email: "limited@example.com",
      consentConfirmed: "true",
    }),
    {
      getUser: async () => ({ id: "admin-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => ADMIN_CTX,
      reserveInvitation: async () => ({ id: "inv-102" }),
      sendAuthInvite: async () => ({
        error: { status: 429, code: "over_email_send_rate_limit" },
      }),
      markInvitationSent: async () => ({ updated: true }),
      markInvitationExisting: async () => {},
      markInvitationFailed: async (_id, code) => {
        failCode = code;
      },
      revalidate: () => {},
    }
  );
  assert.equal(failRes.ok, false);
  assert.equal(failCode, "rate_limited");
});
