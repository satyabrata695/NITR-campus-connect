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
const validation = load("src/features/admin/lib/shop-management-validation.ts");
const cores = load("src/features/admin/lib/shop-management-cores.ts", {
  "@/features/authorization/permissions": permissions,
  "./shop-management-validation": validation,
});

function form(entries) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) {
    if (Array.isArray(v)) v.forEach((item) => fd.append(k, item));
    else fd.set(k, String(v));
  }
  return fd;
}

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const KEEPER_ID = "22222222-2222-4222-8222-222222222222";
const SHOP_A = "33333333-3333-4333-8333-333333333333";
const SHOP_B = "44444444-4444-4444-8444-444444444444";
const CAT_1 = "55555555-5555-4555-8555-555555555555";

test("slugifyShopName normalizes names and handles empty/non-latin strings", () => {
  assert.equal(validation.slugifyShopName("SAC Courtyard Café & Grill!"), "sac-courtyard-caf-grill");
  assert.equal(validation.slugifyShopName("  Hall 5   Print Desk  "), "hall-5-print-desk");
  assert.equal(validation.slugifyShopName("!!!"), "campus-shop");
});

test("adminCreateShopSchema enforces draft/unverified defaults and rejects publishing unverified shops", () => {
  const def = validation.adminCreateShopSchema.safeParse({
    name: "Campus Bookshop",
    shopType: "print-stationery",
  });
  assert.equal(def.success, true);
  assert.equal(def.data.initialPublication, "draft");
  assert.equal(def.data.initialVerification, "unverified");
  assert.equal(def.data.isFeatured, false);

  const invalidPub = validation.adminCreateShopSchema.safeParse({
    name: "Campus Bookshop",
    shopType: "print-stationery",
    initialVerification: "unverified",
    initialPublication: "published",
  });
  assert.equal(invalidPub.success, false);
});

test("shopkeeperUpdateShopInfoSchema strips/ignores protected admin fields", () => {
  const parsed = validation.shopkeeperUpdateShopInfoSchema.safeParse({
    shopId: SHOP_A,
    name: "Updated Cafe Name",
    nearbyLandmark: "Opposite Central Library",
    slug: "hijacked-slug",
    publicationStatus: "published",
    verificationStatus: "verified",
    isFeatured: true,
    categoryIds: [CAT_1],
  });
  assert.equal(parsed.success, true);
  assert.equal("slug" in parsed.data, false);
  assert.equal("publicationStatus" in parsed.data, false);
  assert.equal("verificationStatus" in parsed.data, false);
  assert.equal("isFeatured" in parsed.data, false);
  assert.equal(parsed.data.nearbyLandmark, "Opposite Central Library");
});

test("createAdminShopCore and transitionShopLifecycleCore deny non-admins and suspended admins", async () => {
  let called = false;
  const base = {
    isAuthorizationReady: () => true,
    callCreateRpc: async () => {
      called = true;
      return { data: { shop_id: SHOP_A, slug: "test" } };
    },
    callLifecycleRpc: async () => {
      called = true;
      return { data: { shop_id: SHOP_A } };
    },
    revalidate: () => {},
  };

  for (const ctx of [
    null,
    { user_id: KEEPER_ID, role: "student", account_status: "active", assignments: [] },
    { user_id: KEEPER_ID, role: "shopkeeper", account_status: "active", assignments: [{ shop_id: SHOP_A, assignment_role: "manager", publication_status: "published" }] },
    { user_id: ADMIN_ID, role: "admin", account_status: "suspended", assignments: [] },
  ]) {
    const uid = ctx?.user_id ?? KEEPER_ID;
    const cRes = await cores.createAdminShopCore(
      form({ name: "Test Shop", shopType: "cafe-canteen" }),
      { ...base, getUser: async () => (ctx ? { id: uid } : null), getAuthorizationContext: async () => ctx }
    );
    assert.equal(cRes.ok, false);

    const lRes = await cores.transitionShopLifecycleCore(
      form({ shopId: SHOP_A, action: "archive" }),
      { ...base, getUser: async () => (ctx ? { id: uid } : null), getAuthorizationContext: async () => ctx }
    );
    assert.equal(lRes.ok, false);
  }
  assert.equal(called, false);
});

test("active admin create, update, and lifecycle cores invoke RPCs and revalidate", async () => {
  let revalidated = 0;
  const adminDeps = {
    getUser: async () => ({ id: ADMIN_ID }),
    isAuthorizationReady: () => true,
    getAuthorizationContext: async () => ({
      user_id: ADMIN_ID,
      role: "admin",
      account_status: "active",
      assignments: [],
    }),
    revalidate: () => {
      revalidated += 1;
    },
  };

  const c = await cores.createAdminShopCore(
    form({ name: "New Cafe", shopType: "cafe-canteen", catalogMode: "menu", categoryIds: [CAT_1] }),
    {
      ...adminDeps,
      callCreateRpc: async (args) => {
        assert.equal(args.p_initial_publication, "draft");
        assert.equal(args.p_initial_verification, "unverified");
        return { data: { shop_id: SHOP_A, slug: "new-cafe", publication_status: "draft", verification_status: "unverified" } };
      },
    }
  );
  assert.equal(c.ok, true);
  assert.equal(c.data.slug, "new-cafe");

  const l = await cores.transitionShopLifecycleCore(
    form({ shopId: SHOP_A, action: "restore", note: "Reviewing before republish" }),
    {
      ...adminDeps,
      callLifecycleRpc: async (args) => {
        assert.equal(args.lifecycle_action, "restore");
        return { data: { shop_id: SHOP_A, publication_status: "draft", verification_status: "unverified" } };
      },
    }
  );
  assert.equal(l.ok, true);
  assert.equal(revalidated, 2);
});

test("shopkeeperUpdateShopInfoCore enforces assigned non-archived shop access and ignores unassigned/archived shops", async () => {
  let persisted = false;
  const depsFor = (assignments, accountStatus = "active") => ({
    getUser: async () => ({ id: KEEPER_ID }),
    isAuthorizationReady: () => true,
    getAuthorizationContext: async () => ({
      user_id: KEEPER_ID,
      role: "shopkeeper",
      account_status: accountStatus,
      assignments,
    }),
    persistShopInfo: async () => {
      persisted = true;
      return { error: null };
    },
    revalidate: () => {},
  });

  // Unassigned SHOP_B denied
  const r1 = await cores.shopkeeperUpdateShopInfoCore(
    form({ shopId: SHOP_B, name: "Hijack" }),
    depsFor([{ shop_id: SHOP_A, assignment_role: "manager", publication_status: "published" }])
  );
  assert.equal(r1.ok, false);

  // Archived SHOP_A denied
  const r2 = await cores.shopkeeperUpdateShopInfoCore(
    form({ shopId: SHOP_A, name: "Archived Edit" }),
    depsFor([{ shop_id: SHOP_A, assignment_role: "manager", publication_status: "archived" }])
  );
  assert.equal(r2.ok, false);

  // Suspended keeper denied
  const r3 = await cores.shopkeeperUpdateShopInfoCore(
    form({ shopId: SHOP_A, name: "Suspended Edit" }),
    depsFor([{ shop_id: SHOP_A, assignment_role: "manager", publication_status: "published" }], "suspended")
  );
  assert.equal(r3.ok, false);
  assert.equal(persisted, false);

  // Assigned active SHOP_A allowed
  const r4 = await cores.shopkeeperUpdateShopInfoCore(
    form({ shopId: SHOP_A, name: "Legit Cafe Update", nearbyLandmark: "Near SAC" }),
    depsFor([{ shop_id: SHOP_A, assignment_role: "editor", publication_status: "draft" }])
  );
  assert.equal(r4.ok, true);
  assert.equal(persisted, true);
});
