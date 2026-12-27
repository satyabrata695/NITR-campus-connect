const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const ts = require("typescript");

function loadTsModule(relPath) {
  const fullPath = path.join(process.cwd(), relPath);
  const src = fs.readFileSync(fullPath, "utf8");
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: fullPath,
  });

  const mod = { exports: {} };
  const localRequire = (specifier) => {
    if (specifier.startsWith("@/")) {
      const target = specifier.replace("@/", "src/");
      const candidate = fs.existsSync(path.join(process.cwd(), `${target}.ts`))
        ? `${target}.ts`
        : `${target}/index.ts`;
      return loadTsModule(candidate);
    }
    if (specifier.startsWith(".")) {
      const dir = path.dirname(relPath);
      const joined = path.join(dir, specifier);
      const candidate = fs.existsSync(path.join(process.cwd(), `${joined}.ts`))
        ? `${joined}.ts`
        : `${joined}/index.ts`;
      return loadTsModule(candidate);
    }
    return require(specifier);
  };

  const fn = new Function(
    "exports",
    "require",
    "module",
    "__filename",
    "__dirname",
    outputText
  );
  fn(mod.exports, localRequire, mod, fullPath, path.dirname(fullPath));
  return mod.exports;
}

const validation = loadTsModule("src/features/catalog/lib/catalog-validation.ts");
const cores = loadTsModule("src/features/catalog/lib/catalog-cores.ts");

const SHOP_A = "11111111-1111-4111-8111-111111111111";
const SHOP_B = "22222222-2222-4222-8222-222222222222";
const CAT_1 = "33333333-3333-4333-8333-333333333333";
const ITEM_1 = "44444444-4444-4444-8444-444444444444";

function makeForm(entries) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) {
    fd.set(k, String(v));
  }
  return fd;
}

function makeAuthContext(overrides = {}) {
  return {
    user_id: "user-1",
    role: "shopkeeper",
    account_status: "active",
    assignments: [
      {
        shop_id: SHOP_A,
        assignment_role: "manager",
        publication_status: "published",
      },
    ],
    ...overrides,
  };
}

test("getCatalogWorkspaceCopy adapts terminology and dietary controls by shop/catalog type", () => {
  const restaurant = validation.getCatalogWorkspaceCopy("restaurant", "menu");
  assert.equal(restaurant.title, "Menu Management");
  assert.equal(restaurant.defaultItemType, "food");
  assert.equal(restaurant.showDietaryControls, true);

  const cafe = validation.getCatalogWorkspaceCopy("cafe-canteen", "menu");
  assert.equal(cafe.title, "Food & Beverage Management");
  assert.equal(cafe.showDietaryControls, true);

  const retail = validation.getCatalogWorkspaceCopy("retail-store", "products");
  assert.equal(retail.title, "Product Management");
  assert.equal(retail.defaultItemType, "product");
  assert.equal(retail.showDietaryControls, false);

  const print = validation.getCatalogWorkspaceCopy("print-stationery", "services");
  assert.equal(print.title, "Service Catalogue Management");
  assert.equal(print.defaultItemType, "service");
  assert.equal(print.showDietaryControls, false);
});

test("parseInrPrice validates exact INR amounts and rejects invalid inputs", () => {
  assert.deepEqual(validation.parseInrPrice(""), { ok: true, value: null });
  assert.deepEqual(validation.parseInrPrice("   "), { ok: true, value: null });
  assert.deepEqual(validation.parseInrPrice("0"), { ok: true, value: 0 });
  assert.deepEqual(validation.parseInrPrice("45"), { ok: true, value: 45 });
  assert.deepEqual(validation.parseInrPrice("49.50"), { ok: true, value: 49.5 });
  assert.deepEqual(validation.parseInrPrice("125.75"), { ok: true, value: 125.75 });

  assert.equal(validation.parseInrPrice("-10").ok, false);
  assert.equal(validation.parseInrPrice("12.345").ok, false);
  assert.equal(validation.parseInrPrice("1e3").ok, false);
  assert.equal(validation.parseInrPrice("abc").ok, false);
  assert.equal(validation.parseInrPrice("1000000").ok, false);
});

test("deriveItemState distinguishes active, draft, and archived states cleanly", () => {
  assert.equal(validation.deriveItemState(true, false), "active");
  assert.equal(validation.deriveItemState(false, false), "draft");
  assert.equal(validation.deriveItemState(false, true), "archived");
});

test("catalogItemCreateSchema supports vegan for food and rejects dietaryType for non-food", () => {
  const veganFood = validation.catalogItemCreateSchema.safeParse({
    shopId: SHOP_A,
    categoryId: CAT_1,
    name: "Oat Milk Cold Coffee",
    itemType: "food",
    priceRaw: "85.00",
    dietaryType: "vegan",
    visibilityState: "active",
  });
  assert.equal(veganFood.success, true);

  const nonFoodDietary = validation.catalogItemCreateSchema.safeParse({
    shopId: SHOP_A,
    categoryId: CAT_1,
    name: "Spiral Binding",
    itemType: "service",
    priceRaw: "30",
    dietaryType: "veg",
    visibilityState: "active",
  });
  assert.equal(nonFoodDietary.success, false);
  assert.match(
    nonFoodDietary.error.issues[0].message,
    /applies only to food items/i
  );
});

test("createCatalogCategoryCore denies anonymous, student, unassigned keeper, and suspended keeper", async () => {
  const fd = makeForm({ shopId: SHOP_A, name: "Snacks", sortOrder: "1" });
  let insertCalled = false;
  const insertCategory = async () => {
    insertCalled = true;
    return { data: { id: CAT_1 }, error: null };
  };

  // Anonymous
  let res = await cores.createCatalogCategoryCore(fd, {
    getUser: async () => null,
    isAuthorizationReady: () => true,
    getAuthorizationContext: async () => null,
    revalidate: () => {},
    insertCategory,
  });
  assert.equal(res.ok, false);

  // Student
  res = await cores.createCatalogCategoryCore(fd, {
    getUser: async () => ({ id: "user-1" }),
    isAuthorizationReady: () => true,
    getAuthorizationContext: async () =>
      makeAuthContext({ role: "student", assignments: [] }),
    revalidate: () => {},
    insertCategory,
  });
  assert.equal(res.ok, false);

  // Archived assigned shop
  res = await cores.createCatalogCategoryCore(fd, {
    getUser: async () => ({ id: "user-1" }),
    isAuthorizationReady: () => true,
    getAuthorizationContext: async () =>
      makeAuthContext({
        assignments: [
          { shop_id: SHOP_A, assignment_role: "manager", publication_status: "archived" },
        ],
      }),
    revalidate: () => {},
    insertCategory,
  });
  assert.equal(res.ok, false);

  // Unassigned shopkeeper trying Shop B
  const fdShopB = makeForm({ shopId: SHOP_B, name: "Snacks", sortOrder: "1" });
  res = await cores.createCatalogCategoryCore(fdShopB, {
    getUser: async () => ({ id: "user-1" }),
    isAuthorizationReady: () => true,
    getAuthorizationContext: async () => makeAuthContext(),
    revalidate: () => {},
    insertCategory,
  });
  assert.equal(res.ok, false);

  // Suspended shopkeeper
  res = await cores.createCatalogCategoryCore(fd, {
    getUser: async () => ({ id: "user-1" }),
    isAuthorizationReady: () => true,
    getAuthorizationContext: async () =>
      makeAuthContext({ account_status: "suspended" }),
    revalidate: () => {},
    insertCategory,
  });
  assert.equal(res.ok, false);
  assert.equal(insertCalled, false);
});

test("createCatalogItemCore allows assigned shopkeeper and active admin while stripping non-food dietaryType", async () => {
  const fd = makeForm({
    shopId: SHOP_A,
    categoryId: CAT_1,
    name: "Masala Dosa",
    description: "Crispy rice crepe with sambar",
    itemType: "food",
    price: "60.50",
    unit: "per plate",
    availabilityStatus: "available",
    dietaryType: "vegan",
    isFeatured: "true",
    visibilityState: "active",
    sortOrder: "2",
  });

  // Assigned shopkeeper
  const revalidated = [];
  let insertedRow = null;
  let res = await cores.createCatalogItemCore(fd, {
    getUser: async () => ({ id: "user-1" }),
    isAuthorizationReady: () => true,
    getAuthorizationContext: async () => makeAuthContext(),
    revalidate: (shopId) => revalidated.push(shopId),
    insertItem: async (row) => {
      insertedRow = row;
      return { data: { id: ITEM_1 }, error: null };
    },
  });
  assert.equal(res.ok, true);
  assert.equal(insertedRow.price, 60.5);
  assert.equal(insertedRow.currency, "INR");
  assert.equal(insertedRow.dietary_type, "vegan");
  assert.equal(insertedRow.is_active, true);
  assert.equal(insertedRow.is_archived, false);
  assert.deepEqual(revalidated, [SHOP_A]);

  // Active administrator on Shop B (not in assignments; DB trigger audits atomically)
  const fdAdmin = makeForm({
    shopId: SHOP_B,
    categoryId: CAT_1,
    name: "A4 Color Print",
    itemType: "service",
    price: "10",
    unit: "per page",
    dietaryType: "veg", // stripped for non-food
    visibilityState: "draft",
  });
  res = await cores.createCatalogItemCore(fdAdmin, {
    getUser: async () => ({ id: "admin-1" }),
    isAuthorizationReady: () => true,
    getAuthorizationContext: async () =>
      makeAuthContext({
        user_id: "admin-1",
        role: "admin",
        assignments: [],
      }),
    revalidate: (shopId) => revalidated.push(shopId),
    insertItem: async (row) => {
      insertedRow = row;
      return { data: { id: ITEM_1 }, error: null };
    },
  });
  assert.equal(res.ok, true);
  assert.equal(insertedRow.dietary_type, null);
  assert.equal(insertedRow.is_active, false);
  assert.equal(insertedRow.is_archived, false);
  assert.deepEqual(revalidated, [SHOP_A, SHOP_B]);
});

test("toggleCatalogCategoryArchiveCore maps trigger 23514 error clearly", async () => {
  const fd = makeForm({
    shopId: SHOP_A,
    categoryId: CAT_1,
    isActive: "false",
  });
  const res = await cores.toggleCatalogCategoryArchiveCore(fd, {
    getUser: async () => ({ id: "user-1" }),
    isAuthorizationReady: () => true,
    getAuthorizationContext: async () => makeAuthContext(),
    revalidate: () => {},
    setCategoryActive: async () => ({
      data: null,
      error: {
        code: "23514",
        message: "Archive or move active catalogue items before archiving this category",
      },
    }),
  });
  assert.equal(res.ok, false);
  assert.match(res.error, /Move or archive all active items/i);
});

test("setCatalogItemArchiveCore archives and restores to draft cleanly for admins and keepers", async () => {
  const resArchive = await cores.setCatalogItemArchiveCore(
    makeForm({ shopId: SHOP_A, itemId: ITEM_1, archive: "true" }),
    {
      getUser: async () => ({ id: "admin-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () =>
        makeAuthContext({ user_id: "admin-1", role: "admin", assignments: [] }),
      revalidate: () => {},
      setArchive: async () => ({
        data: { id: ITEM_1, name: "Veg Thali" },
        error: null,
      }),
    }
  );
  assert.equal(resArchive.ok, true);
  assert.match(resArchive.message, /archived/i);

  const resRestore = await cores.setCatalogItemArchiveCore(
    makeForm({ shopId: SHOP_A, itemId: ITEM_1, archive: "false" }),
    {
      getUser: async () => ({ id: "user-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => makeAuthContext(),
      revalidate: () => {},
      setArchive: async () => ({
        data: { id: ITEM_1, name: "Veg Thali" },
        error: null,
      }),
    }
  );
  assert.equal(resRestore.ok, true);
  assert.match(resRestore.message, /draft/i);
});
