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

const validation = load("src/features/shopkeeper/lib/validation.ts");
const { submitShopkeeperRequestCore } = load(
  "src/features/shopkeeper/lib/submit-request-core.ts",
  { "./validation": validation }
);

function form(values) {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
}

const VALID_UUID = "11111111-2222-4333-8444-555555555555";

test("validation accepts valid existing-shop and new-shop inputs and rejects invalid fields", () => {
  assert.equal(
    validation.shopkeeperRequestInputSchema.safeParse({
      requestType: "existing",
      shopId: VALID_UUID,
      proposedShopName: "",
      relationship: "Owner",
      message: "I have operated this campus shop since 2022.",
    }).success,
    true
  );

  assert.equal(
    validation.shopkeeperRequestInputSchema.safeParse({
      requestType: "new",
      shopId: "",
      proposedShopName: "Campus Tea Corner",
      relationship: "Manager",
      message: "Located near SAC, open 8 AM to 10 PM daily.",
    }).success,
    true
  );

  // Malformed UUID
  assert.equal(
    validation.shopkeeperRequestInputSchema.safeParse({
      requestType: "existing",
      shopId: "not-a-uuid",
      message: "I manage this shop on campus.",
    }).success,
    false
  );

  // Missing proposed name
  assert.equal(
    validation.shopkeeperRequestInputSchema.safeParse({
      requestType: "new",
      proposedShopName: " ",
      message: "Located near SAC, open 8 AM to 10 PM daily.",
    }).success,
    false
  );

  // Too-short message
  assert.equal(
    validation.shopkeeperRequestInputSchema.safeParse({
      requestType: "new",
      proposedShopName: "Tea Stall",
      message: "short",
    }).success,
    false
  );
});

test("submitShopkeeperRequestCore rejects unauthenticated, unverified, and suspended users", async () => {
  const validForm = () =>
    form({
      requestType: "new",
      proposedShopName: "Campus Book Corner",
      message: "Stationery and printing shop near the main gate.",
    });

  const baseDeps = {
    isAuthorizationReady: () => true,
    getAuthorizationContext: async () => ({ account_status: "active" }),
    verifyPublicShop: async () => ({ exists: true, name: "Shop" }),
    insertRequest: async () => ({ id: "req-1" }),
    revalidate: () => {},
  };

  const unauth = await submitShopkeeperRequestCore(validForm(), {
    ...baseDeps,
    getUser: async () => null,
  });
  assert.equal(unauth.ok, false);

  const unverified = await submitShopkeeperRequestCore(validForm(), {
    ...baseDeps,
    getUser: async () => ({ id: "user-1", email_confirmed_at: null }),
  });
  assert.equal(unverified.ok, false);
  assert(/verify your email/i.test(unverified.error ?? ""));

  const suspended = await submitShopkeeperRequestCore(validForm(), {
    ...baseDeps,
    getUser: async () => ({
      id: "user-1",
      email_confirmed_at: "2026-01-01T00:00:00Z",
    }),
    getAuthorizationContext: async () => ({ account_status: "suspended" }),
  });
  assert.equal(suspended.ok, false);
});

test("submitShopkeeperRequestCore rejects nonexistent/unpublished existing shops", async () => {
  let insertCalled = false;
  const result = await submitShopkeeperRequestCore(
    form({
      requestType: "existing",
      shopId: VALID_UUID,
      message: "I am the manager of this listed shop.",
    }),
    {
      getUser: async () => ({
        id: "user-1",
        email_confirmed_at: "2026-01-01T00:00:00Z",
      }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => ({ account_status: "active" }),
      verifyPublicShop: async () => ({ exists: false }),
      insertRequest: async () => {
        insertCalled = true;
        return { id: "req-1" };
      },
      revalidate: () => {},
    }
  );
  assert.equal(result.ok, false);
  assert.equal(insertCalled, false);
});

test("submitShopkeeperRequestCore ignores client-supplied privileged fields and handles duplicate 23505", async () => {
  const inserted = [];
  let revalidated = false;
  const res = await submitShopkeeperRequestCore(
    form({
      requestType: "existing",
      shopId: VALID_UUID,
      relationship: "Owner",
      message: "I own this canteen and want to update daily hours.",
      requester_id: "other-user",
      request_status: "approved",
      reviewed_by: "admin-user",
      role: "shopkeeper",
    }),
    {
      getUser: async () => ({
        id: "user-1",
        email_confirmed_at: "2026-01-01T00:00:00Z",
      }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => ({ account_status: "active" }),
      verifyPublicShop: async () => ({ exists: true, name: "SAC Canteen" }),
      insertRequest: async (payload) => {
        inserted.push(payload);
        return { id: "req-123" };
      },
      revalidate: () => {
        revalidated = true;
      },
    }
  );

  assert.equal(res.ok, true);
  assert.equal(res.targetName, "SAC Canteen");
  assert.equal(revalidated, true);
  assert.deepEqual(inserted, [
    {
      requesterId: "user-1",
      shopId: VALID_UUID,
      proposedShopName: null,
      message:
        "Relationship: Owner\n\nI own this canteen and want to update daily hours.",
    },
  ]);

  const dup = await submitShopkeeperRequestCore(
    form({
      requestType: "existing",
      shopId: VALID_UUID,
      message: "Submitting duplicate request for same shop.",
    }),
    {
      getUser: async () => ({
        id: "user-1",
        email_confirmed_at: "2026-01-01T00:00:00Z",
      }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => ({ account_status: "active" }),
      verifyPublicShop: async () => ({ exists: true, name: "SAC Canteen" }),
      insertRequest: async () => ({ error: true, errorCode: "23505" }),
      revalidate: () => {},
    }
  );
  assert.equal(dup.ok, false);
  assert.equal(dup.duplicate, true);
});
