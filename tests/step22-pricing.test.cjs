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

const validation = loadTsModule("src/features/pricing/lib/pricing-validation.ts");
const cores = loadTsModule("src/features/pricing/lib/pricing-cores.ts");

const SHOP_A = "11111111-1111-4111-8111-111111111111";
const SHOP_B = "22222222-2222-4222-8222-222222222222";
const ITEM_1 = "44444444-4444-4444-8444-444444444444";
const ITEM_2 = "55555555-5555-4555-8555-555555555555";
const ITEM_3 = "66666666-6666-4666-8666-666666666666";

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

test("parseOptionalInr distinguishes ₹0 free from empty enquiry-only and rejects invalid decimals/negatives", () => {
  assert.deepEqual(validation.parseOptionalInr(""), { ok: true, value: null });
  assert.deepEqual(validation.parseOptionalInr("   "), { ok: true, value: null });
  assert.deepEqual(validation.parseOptionalInr("0"), { ok: true, value: 0 });
  assert.deepEqual(validation.parseOptionalInr("0.00"), { ok: true, value: 0 });
  assert.deepEqual(validation.parseOptionalInr("19.99"), { ok: true, value: 19.99 });
  assert.deepEqual(validation.parseOptionalInr("999999.99"), {
    ok: true,
    value: 999999.99,
  });

  assert.equal(validation.parseOptionalInr("-5").ok, false);
  assert.equal(validation.parseOptionalInr("12.345").ok, false);
  assert.equal(validation.parseOptionalInr("1000000").ok, false);
  assert.equal(validation.parseOptionalInr("abc").ok, false);
  assert.equal(validation.parseOptionalInr("1e4").ok, false);
});

test("computeDiscountMetrics computes exact savings and rejects invalid discounts", () => {
  const valid = validation.computeDiscountMetrics(120, 90);
  assert.deepEqual(valid, {
    originalPrice: 120,
    discountedPrice: 90,
    savingsAmount: 30,
    discountPercent: 25,
  });

  const decimalValid = validation.computeDiscountMetrics(99.99, 79.99);
  assert.equal(decimalValid.savingsAmount, 20);
  assert.equal(decimalValid.discountPercent, 20);

  // Invalid discounts: equal, higher, zero, negative, or missing regular price
  assert.equal(validation.computeDiscountMetrics(100, 100), null);
  assert.equal(validation.computeDiscountMetrics(100, 120), null);
  assert.equal(validation.computeDiscountMetrics(100, 0), null);
  assert.equal(validation.computeDiscountMetrics(100, -10), null);
  assert.equal(validation.computeDiscountMetrics(null, 50), null);
});

test("computeBulkPreview accurately calculates all 5 operations and flags invalid rows", () => {
  const sampleItems = [
    {
      id: ITEM_1,
      name: "Masala Dosa",
      price: 60,
      originalPrice: null,
      unit: "plate",
      isArchived: false,
      updatedAt: "2026-12-27T10:00:00.000Z",
    },
    {
      id: ITEM_2,
      name: "Special Thali",
      price: 80,
      originalPrice: 100,
      unit: "plate",
      isArchived: false,
      updatedAt: "2026-12-27T10:00:00.000Z",
    },
  ];

  // 1. set_fixed (clears existing discount on Item 2)
  const fixed = validation.computeBulkPreview(sampleItems, "set_fixed", "75.50");
  assert.equal(fixed.canApply, true);
  assert.equal(fixed.rows[0].proposedPrice, 75.5);
  assert.equal(fixed.rows[0].rupeeDiff, 15.5);
  assert.equal(fixed.rows[1].proposedPrice, 75.5);
  assert.equal(fixed.rows[1].clearsDiscount, true);
  assert.equal(fixed.clearsDiscountCount, 1);

  // 2. increase_fixed (exact paise arithmetic, preserves valid discount on Item 2 since 85 < 100)
  const incFixed = validation.computeBulkPreview(
    sampleItems,
    "increase_fixed",
    "5.25"
  );
  assert.equal(incFixed.canApply, true);
  assert.equal(incFixed.rows[0].proposedPrice, 65.25);
  assert.equal(incFixed.rows[1].proposedPrice, 85.25);
  assert.equal(incFixed.rows[1].proposedOriginalPrice, 100);
  assert.equal(incFixed.rows[1].clearsDiscount, false);

  // 3. decrease_fixed causing negative price invalidates batch
  const decTooMuch = validation.computeBulkPreview(
    sampleItems,
    "decrease_fixed",
    "70"
  );
  assert.equal(decTooMuch.canApply, false);
  assert.equal(decTooMuch.invalidCount, 1);
  assert.equal(decTooMuch.rows[0].valid, false);
  assert.match(decTooMuch.rows[0].error, /negative/i);

  // 4. increase_percent (10% raises 60 -> 66, 80 -> 88)
  const incPct = validation.computeBulkPreview(
    sampleItems,
    "increase_percent",
    "10"
  );
  assert.equal(incPct.canApply, true);
  assert.equal(incPct.rows[0].proposedPrice, 66);
  assert.equal(incPct.rows[0].percentDiff, 10);
  assert.equal(incPct.rows[1].proposedPrice, 88);

  // 5. decrease_percent (15% lowers 60 -> 51, 80 -> 68)
  const decPct = validation.computeBulkPreview(
    sampleItems,
    "decrease_percent",
    "15"
  );
  assert.equal(decPct.canApply, true);
  assert.equal(decPct.rows[0].proposedPrice, 51);
  assert.equal(decPct.rows[1].proposedPrice, 68);

  // Enquiry-only item rejected on relative ops, allowed on set_fixed
  const withEnquiry = [
    ...sampleItems,
    {
      id: ITEM_3,
      name: "Custom Cake",
      price: null,
      originalPrice: null,
      unit: "kg",
      isArchived: false,
      updatedAt: "2026-12-27T10:00:00.000Z",
    },
  ];
  const relWithEnquiry = validation.computeBulkPreview(
    withEnquiry,
    "increase_fixed",
    "10"
  );
  assert.equal(relWithEnquiry.canApply, false);
  assert.equal(relWithEnquiry.invalidCount, 1);

  const fixedWithEnquiry = validation.computeBulkPreview(
    withEnquiry,
    "set_fixed",
    "500"
  );
  assert.equal(fixedWithEnquiry.canApply, true);
  assert.equal(fixedWithEnquiry.rows[2].proposedPrice, 500);
});

test("computePriceDelta classifies increase, decrease, set, cleared, and unchanged", () => {
  assert.deepEqual(validation.computePriceDelta(50, 60), {
    direction: "up",
    rupeeDiff: 10,
    percentDiff: 20,
  });
  assert.deepEqual(validation.computePriceDelta(100, 75), {
    direction: "down",
    rupeeDiff: -25,
    percentDiff: -25,
  });
  assert.equal(validation.computePriceDelta(null, 40).direction, "set");
  assert.equal(validation.computePriceDelta(40, null).direction, "cleared");
  assert.equal(validation.computePriceDelta(40, 40).direction, "same");
});

test("updateItemPriceCore enforces authorization, discount rules, free vs enquiry, and concurrency conflict mapping", async () => {
  let rpcCalled = false;
  const noopRpc = async () => {
    rpcCalled = true;
    return { data: { id: ITEM_1, price: 50, originalPrice: null }, error: null };
  };

  // Anonymous denied
  let res = await cores.updateItemPriceCore(
    makeForm({ shopId: SHOP_A, itemId: ITEM_1, regularPrice: "50" }),
    {
      getUser: async () => null,
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => null,
      revalidate: () => {},
      callUpdateRpc: noopRpc,
    }
  );
  assert.equal(res.ok, false);

  // Student denied
  res = await cores.updateItemPriceCore(
    makeForm({ shopId: SHOP_A, itemId: ITEM_1, regularPrice: "50" }),
    {
      getUser: async () => ({ id: "user-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () =>
        makeAuthContext({ role: "student", assignments: [] }),
      revalidate: () => {},
      callUpdateRpc: noopRpc,
    }
  );
  assert.equal(res.ok, false);

  // Unassigned shopkeeper denied on Shop B
  res = await cores.updateItemPriceCore(
    makeForm({ shopId: SHOP_B, itemId: ITEM_1, regularPrice: "50" }),
    {
      getUser: async () => ({ id: "user-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => makeAuthContext(),
      revalidate: () => {},
      callUpdateRpc: noopRpc,
    }
  );
  assert.equal(res.ok, false);

  // Suspended shopkeeper denied
  res = await cores.updateItemPriceCore(
    makeForm({ shopId: SHOP_A, itemId: ITEM_1, regularPrice: "50" }),
    {
      getUser: async () => ({ id: "user-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () =>
        makeAuthContext({ account_status: "suspended" }),
      revalidate: () => {},
      callUpdateRpc: noopRpc,
    }
  );
  assert.equal(res.ok, false);

  // Invalid discount (>= regular price) blocked before RPC
  res = await cores.updateItemPriceCore(
    makeForm({
      shopId: SHOP_A,
      itemId: ITEM_1,
      regularPrice: "80",
      discountedPrice: "80",
    }),
    {
      getUser: async () => ({ id: "user-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => makeAuthContext(),
      revalidate: () => {},
      callUpdateRpc: noopRpc,
    }
  );
  assert.equal(res.ok, false);
  assert.match(res.error, /strictly lower/i);
  assert.equal(rpcCalled, false);

  // Valid discounted update passes exact arguments & revalidates
  let capturedArgs = null;
  const revalidated = [];
  res = await cores.updateItemPriceCore(
    makeForm({
      shopId: SHOP_A,
      itemId: ITEM_1,
      priceOnEnquiry: "false",
      regularPrice: "120",
      discountedPrice: "95.50",
      unit: "plate",
      reason: "Lunch special",
      expectedUpdatedAt: "2026-12-27T10:00:00.000Z",
    }),
    {
      getUser: async () => ({ id: "user-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => makeAuthContext(),
      revalidate: (sid) => revalidated.push(sid),
      callUpdateRpc: async (args) => {
        capturedArgs = args;
        return {
          data: {
            id: ITEM_1,
            price: 95.5,
            originalPrice: 120,
            unit: "plate",
            updatedAt: "2026-12-27T10:05:00.000Z",
            priceUpdatedAt: "2026-12-27T10:05:00.000Z",
          },
          error: null,
        };
      },
    }
  );
  assert.equal(res.ok, true);
  assert.equal(capturedArgs.new_regular_price, 120);
  assert.equal(capturedArgs.new_discounted_price, 95.5);
  assert.equal(capturedArgs.change_reason, "Lunch special");
  assert.deepEqual(revalidated, [SHOP_A]);

  // Concurrency conflict (40001) surfaces conflict: true
  res = await cores.updateItemPriceCore(
    makeForm({ shopId: SHOP_A, itemId: ITEM_1, regularPrice: "55" }),
    {
      getUser: async () => ({ id: "user-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => makeAuthContext(),
      revalidate: () => {},
      callUpdateRpc: async () => ({
        data: null,
        error: {
          code: "40001",
          message: 'Price conflict: "Masala Dosa" was modified by another session.',
        },
      }),
    }
  );
  assert.equal(res.ok, false);
  assert.equal(res.conflict, true);
});

test("bulkUpdatePricesCore deduplicates items, enforces authorization, and allows active admin", async () => {
  let rpcArgs = null;
  const res = await cores.bulkUpdatePricesCore(
    {
      shopId: SHOP_B,
      operation: "increase_percent",
      amountRaw: "10",
      reason: "Semester revision",
      items: [
        { itemId: ITEM_1, expectedUpdatedAt: "2026-12-27T10:00:00.000Z" },
        { itemId: ITEM_1, expectedUpdatedAt: "2026-12-27T10:00:00.000Z" },
        { itemId: ITEM_2, expectedUpdatedAt: "2026-12-27T10:00:00.000Z" },
      ],
    },
    {
      getUser: async () => ({ id: "admin-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () =>
        makeAuthContext({ user_id: "admin-1", role: "admin", assignments: [] }),
      revalidate: () => {},
      callBulkRpc: async (args) => {
        rpcArgs = args;
        return { data: { updatedCount: 2 }, error: null };
      },
    }
  );
  assert.equal(res.ok, true);
  assert.equal(rpcArgs.target_items.length, 2);
  assert.equal(rpcArgs.amount, 10);
  assert.equal(rpcArgs.change_reason, "Semester revision");
});

test("getPricingWorkspaceCopy adapts terminology for restaurants, retail stores, and services", () => {
  assert.match(
    validation.getPricingWorkspaceCopy("restaurant", "menu").heading,
    /Menu Pricing/i
  );
  assert.match(
    validation.getPricingWorkspaceCopy("retail-store", "products").heading,
    /Product Pricing/i
  );
  assert.match(
    validation.getPricingWorkspaceCopy("print-stationery", "services").heading,
    /Service Rate Card/i
  );
});
