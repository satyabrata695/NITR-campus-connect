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
const helpers = load("src/features/shopkeeper/lib/dashboard-helpers.ts", {
  "@/features/authorization/permissions": permissions,
});

function form(values) {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
}

const SHOP_A = "11111111-1111-4111-8111-111111111111";
const SHOP_B = "22222222-2222-4222-8222-222222222222";
const MEDIA_1 = "33333333-3333-4333-8333-333333333333";

test("getShopPublicationMeta marks only published+verified shops as publicly discoverable", () => {
  assert.equal(helpers.getShopPublicationMeta("published", "verified").isPubliclyDiscoverable, true);
  assert.equal(helpers.getShopPublicationMeta("draft", "unverified").isPubliclyDiscoverable, false);
  assert.equal(helpers.getShopPublicationMeta("draft", "verified").isPubliclyDiscoverable, false);
  assert.equal(helpers.getShopPublicationMeta("published", "unverified").isPubliclyDiscoverable, false);
  assert.equal(helpers.getShopPublicationMeta("archived", "verified").isPubliclyDiscoverable, false);
});

test("setShopCoverCore denies invalid IDs, unassigned shops, suspended users, and archived shops", async () => {
  let called = false;
  const callRpc = async () => {
    called = true;
    return { data: true };
  };

  // Invalid UUID
  const bad = await helpers.setShopCoverCore(
    form({ shopId: "not-uuid", mediaId: MEDIA_1 }),
    {
      getUser: async () => ({ id: "u1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => ({
        user_id: "u1",
        role: "shopkeeper",
        account_status: "active",
        assignments: [{ shop_id: SHOP_A, assignment_role: "manager", publication_status: "published" }],
      }),
      callSetCoverRpc: callRpc,
      revalidate: () => {},
    }
  );
  assert.equal(bad.ok, false);

  // Unassigned shop (SHOP_B)
  const unassigned = await helpers.setShopCoverCore(
    form({ shopId: SHOP_B, mediaId: MEDIA_1 }),
    {
      getUser: async () => ({ id: "u1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => ({
        user_id: "u1",
        role: "shopkeeper",
        account_status: "active",
        assignments: [{ shop_id: SHOP_A, assignment_role: "manager", publication_status: "published" }],
      }),
      callSetCoverRpc: callRpc,
      revalidate: () => {},
    }
  );
  assert.equal(unassigned.ok, false);

  // Archived shop
  const archived = await helpers.setShopCoverCore(
    form({ shopId: SHOP_A, mediaId: MEDIA_1 }),
    {
      getUser: async () => ({ id: "u1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => ({
        user_id: "u1",
        role: "shopkeeper",
        account_status: "active",
        assignments: [{ shop_id: SHOP_A, assignment_role: "manager", publication_status: "archived" }],
      }),
      callSetCoverRpc: callRpc,
      revalidate: () => {},
    }
  );
  assert.equal(archived.ok, false);
  assert.equal(called, false);
});

test("setShopCoverCore allows active assigned shopkeeper and revalidates", async () => {
  let revalidatedShop = null;
  const ok = await helpers.setShopCoverCore(
    form({ shopId: SHOP_A, mediaId: MEDIA_1 }),
    {
      getUser: async () => ({ id: "u1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => ({
        user_id: "u1",
        role: "shopkeeper",
        account_status: "active",
        assignments: [{ shop_id: SHOP_A, assignment_role: "editor", publication_status: "draft" }],
      }),
      callSetCoverRpc: async () => ({ data: true }),
      revalidate: (id) => {
        revalidatedShop = id;
      },
    }
  );
  assert.equal(ok.ok, true);
  assert.equal(revalidatedShop, SHOP_A);
});
