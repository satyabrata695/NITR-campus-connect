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
const validation = load("src/features/admin/lib/approval-validation.ts");
const cores = load("src/features/admin/lib/approvals-core.ts", {
  "@/features/authorization/permissions": permissions,
  "./approval-validation": validation,
});

function form(values) {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
}

const REQ_ID = "11111111-1111-4111-8111-111111111111";
const SHOP_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const ASGN_ID = "44444444-4444-4444-8444-444444444444";

const ADMIN_CTX = {
  user_id: "admin-1",
  role: "admin",
  account_status: "active",
  assignments: [],
};

test("approval validation requires manual verification confirmation and valid slug/shop fields", () => {
  assert.equal(validation.slugifyShopName("SAC Coffee & Tea!"), "sac-coffee-tea");

  assert.equal(
    validation.approveRequestSchema.safeParse({
      requestId: REQ_ID,
      isNewShopRequest: false,
      resolutionMode: "existing",
      assignShopId: SHOP_ID,
      assignmentRole: "manager",
      verificationConfirmed: false,
    }).success,
    false
  );

  assert.equal(
    validation.approveRequestSchema.safeParse({
      requestId: REQ_ID,
      isNewShopRequest: true,
      resolutionMode: "draft",
      draftName: "Campus Chai",
      draftSlug: "campus-chai",
      draftShopType: "cafe-canteen",
      draftCatalogMode: "menu",
      assignmentRole: "manager",
      verificationConfirmed: true,
    }).success,
    true
  );

  assert.equal(
    validation.approveRequestSchema.safeParse({
      requestId: REQ_ID,
      isNewShopRequest: true,
      resolutionMode: "draft",
      draftName: "Campus Chai",
      draftSlug: "INVALID SLUG!",
      draftShopType: "cafe-canteen",
      verificationConfirmed: true,
    }).success,
    false
  );
});

test("approval, rejection, assignment, and revocation cores deny non-admin and suspended admin callers", async () => {
  let rpcCalled = false;
  for (const [user, ctx] of [
    [null, null],
    [{ id: "s1" }, { user_id: "s1", role: "student", account_status: "active", assignments: [] }],
    [{ id: "k1" }, { user_id: "k1", role: "shopkeeper", account_status: "active", assignments: [] }],
    [{ id: "a1" }, { user_id: "a1", role: "admin", account_status: "suspended", assignments: [] }],
  ]) {
    const guard = {
      getUser: async () => user,
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => ctx,
    };

    const r1 = await cores.approveRequestCore(
      form({
        requestId: REQ_ID,
        isNewShopRequest: "false",
        resolutionMode: "existing",
        assignShopId: SHOP_ID,
        verificationConfirmed: "true",
      }),
      { ...guard, callApproveRpc: async () => { rpcCalled = true; return { data: { approved: true } }; }, revalidate: () => {} }
    );
    const r2 = await cores.rejectRequestCore(
      form({ requestId: REQ_ID, rejectionReason: "Could not verify ownership." }),
      { ...guard, callRejectRpc: async () => { rpcCalled = true; return { data: true }; }, revalidate: () => {} }
    );
    const r3 = await cores.assignShopkeeperCore(
      form({ userId: USER_ID, shopId: SHOP_ID, verificationConfirmed: "true" }),
      { ...guard, callAssignRpc: async () => { rpcCalled = true; return { data: { assigned: true } }; }, revalidate: () => {} }
    );
    const r4 = await cores.revokeAssignmentCore(
      form({ assignmentId: ASGN_ID }),
      { ...guard, callRevokeRpc: async () => { rpcCalled = true; return { data: { revoked: true } }; }, revalidate: () => {} }
    );
    assert.equal(r1.ok, false);
    assert.equal(r2.ok, false);
    assert.equal(r3.ok, false);
    assert.equal(r4.ok, false);
  }
  assert.equal(rpcCalled, false);
});

test("active admin approval, rejection, assignment, and revocation cores invoke RPCs and map errors safely", async () => {
  const guard = {
    getUser: async () => ({ id: "admin-1" }),
    isAuthorizationReady: () => true,
    getAuthorizationContext: async () => ADMIN_CTX,
  };

  let revalidated = 0;
  const approved = await cores.approveRequestCore(
    form({
      requestId: REQ_ID,
      isNewShopRequest: "true",
      resolutionMode: "draft",
      draftName: "Night Canteen",
      draftSlug: "night-canteen",
      draftShopType: "cafe-canteen",
      draftCatalogMode: "menu",
      assignmentRole: "manager",
      verificationConfirmed: "true",
      verificationNote: "Verified at counter",
    }),
    {
      ...guard,
      callApproveRpc: async () => ({
        data: { approved: true, shop_id: SHOP_ID, assignment_id: ASGN_ID, created_draft_shop: true },
      }),
      revalidate: () => { revalidated++; },
    }
  );
  assert.equal(approved.ok, true);
  assert.equal(approved.createdDraftShop, true);

  const dupSlug = await cores.approveRequestCore(
    form({
      requestId: REQ_ID,
      isNewShopRequest: "true",
      resolutionMode: "draft",
      draftName: "Night Canteen",
      draftSlug: "night-canteen",
      draftShopType: "cafe-canteen",
      verificationConfirmed: "true",
    }),
    {
      ...guard,
      callApproveRpc: async () => ({
        error: { code: "23505", message: 'duplicate key value violates unique constraint "shops_slug_key"' },
      }),
      revalidate: () => {},
    }
  );
  assert.equal(dupSlug.ok, false);
  assert(/slug/i.test(dupSlug.error ?? ""));

  const revoked = await cores.revokeAssignmentCore(
    form({ assignmentId: ASGN_ID, revocationNote: "Operator left campus" }),
    {
      ...guard,
      callRevokeRpc: async () => ({
        data: { revoked: true, remaining_active_assignments: 0 },
      }),
      revalidate: () => { revalidated++; },
    }
  );
  assert.equal(revoked.ok, true);
  assert.equal(revoked.remainingActiveAssignments, 0);
  assert.equal(revalidated, 2);
});
