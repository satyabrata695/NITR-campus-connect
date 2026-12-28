const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");
const ts = require("typescript");

function loadTsModule(relativePath, overrides = {}) {
  const fullPath = path.resolve(process.cwd(), relativePath);
  const source = fs.readFileSync(fullPath, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: fullPath,
  });

  const mod = { exports: {} };
  const customRequire = (specifier) => {
    if (overrides[specifier]) return overrides[specifier];
    if (specifier.startsWith("@/")) {
      const target = path.join("src", specifier.slice(2));
      const candidates = [
        `${target}.ts`,
        `${target}.tsx`,
        path.join(target, "index.ts"),
      ];
      for (const rel of candidates) {
        if (fs.existsSync(path.resolve(process.cwd(), rel))) {
          return loadTsModule(rel, overrides);
        }
      }
    }
    if (specifier.startsWith("./") || specifier.startsWith("../")) {
      const baseDir = path.dirname(relativePath);
      const joined = path.join(baseDir, specifier);
      const candidates = [`${joined}.ts`, `${joined}.tsx`];
      for (const rel of candidates) {
        if (fs.existsSync(path.resolve(process.cwd(), rel))) {
          return loadTsModule(rel, overrides);
        }
      }
    }
    return require(specifier);
  };

  const fn = new Function("exports", "require", "module", outputText);
  fn(mod.exports, customRequire, mod);
  return mod.exports;
}

const validationMod = loadTsModule(
  "src/features/availability/lib/availability-validation.ts"
);
const coresMod = loadTsModule(
  "src/features/availability/lib/availability-cores.ts"
);

function ist(isoNoOffset) {
  return new Date(`${isoNoOffset}+05:30`);
}

const SHOP_A = "11111111-1111-4111-8111-111111111111";
const SHOP_B = "22222222-2222-4222-8222-222222222222";
const ITEM_1 = "aaaa1111-1111-4111-8111-111111111111";
const ITEM_2 = "bbbb2222-2222-4222-8222-222222222222";

describe("Step 25: availability terminology, restock IST conversion & validation", () => {
  it("adapts workspace terminology across food, retail, and service shops", () => {
    const food = validationMod.getAvailabilityWorkspaceCopy("restaurant", "menu");
    assert.match(food.title, /Menu Availability/i);
    assert.equal(food.itemSingular, "menu item");

    const retail = validationMod.getAvailabilityWorkspaceCopy("retail-store", "products");
    assert.match(retail.title, /Product Stock/i);
    assert.equal(retail.itemSingular, "product");

    const service = validationMod.getAvailabilityWorkspaceCopy("print-stationery", "services");
    assert.match(service.title, /Service Availability/i);
    assert.equal(service.itemSingular, "service");
  });

  it("converts Asia/Kolkata restock date+time to UTC ISO and enforces future <= 30 days", () => {
    const now = ist("2026-12-28T10:00:00");

    const empty = validationMod.resolveExpectedRestockIso({
      dateIso: "",
      timeStr: "",
      now,
    });
    assert.equal(empty.ok, true);
    assert.equal(empty.iso, null);

    const partial = validationMod.resolveExpectedRestockIso({
      dateIso: "2026-12-28",
      timeStr: "",
      now,
    });
    assert.equal(partial.ok, false);

    const valid = validationMod.resolveExpectedRestockIso({
      dateIso: "2026-12-28",
      timeStr: "17:00",
      now,
    });
    assert.equal(valid.ok, true);
    assert.equal(valid.iso, ist("2026-12-28T17:00:00").toISOString());

    const past = validationMod.resolveExpectedRestockIso({
      dateIso: "2026-12-28",
      timeStr: "09:00",
      now,
    });
    assert.equal(past.ok, false);
    assert.match(past.error, /future/i);

    const tooFar = validationMod.resolveExpectedRestockIso({
      dateIso: "2027-02-15",
      timeStr: "10:00",
      now,
    });
    assert.equal(tooFar.ok, false);
    assert.match(tooFar.error, /30 days/i);
  });

  it("sanitizes messages, enforces 160-char bound, and clears restock when marked available or unknown", () => {
    const now = ist("2026-12-28T10:00:00");
    const restockIso = ist("2026-12-28T17:00:00").toISOString();

    const soldOut = validationMod.validateSingleAvailabilityInput(
      {
        shopId: SHOP_A,
        itemId: ITEM_1,
        status: "out_of_stock",
        availabilityMessage: "  Sold\u0007 out\t for today  ",
        expectedRestockAtIso: restockIso,
      },
      now
    );
    assert.equal(soldOut.ok, true);
    assert.equal(soldOut.data.availabilityMessage, "Sold out for today");
    assert.equal(soldOut.data.expectedRestockAtIso, restockIso);

    // Marking available clears expectedRestockAtIso cleanly
    const restored = validationMod.validateSingleAvailabilityInput(
      {
        shopId: SHOP_A,
        itemId: ITEM_1,
        status: "available",
        expectedRestockAtIso: restockIso,
      },
      now
    );
    assert.equal(restored.ok, true);
    assert.equal(restored.data.expectedRestockAtIso, null);

    // Marking unknown clears both message and restock
    const unknown = validationMod.validateSingleAvailabilityInput(
      {
        shopId: SHOP_A,
        itemId: ITEM_1,
        status: "unknown",
        availabilityMessage: "Ignored note",
        expectedRestockAtIso: restockIso,
      },
      now
    );
    assert.equal(unknown.ok, true);
    assert.equal(unknown.data.availabilityMessage, null);
    assert.equal(unknown.data.expectedRestockAtIso, null);

    // >160 chars rejected
    const tooLong = validationMod.validateSingleAvailabilityInput(
      {
        shopId: SHOP_A,
        itemId: ITEM_1,
        status: "temporarily_unavailable",
        availabilityMessage: "x".repeat(161),
      },
      now
    );
    assert.equal(tooLong.ok, false);
    assert.match(tooLong.error, /160/);
  });

  it("deduplicates bulk items and maps PostgreSQL conflict/ownership/archive errors", () => {
    const now = ist("2026-12-28T10:00:00");
    const bulk = validationMod.validateBulkAvailabilityInput(
      {
        shopId: SHOP_A,
        items: [
          { itemId: ITEM_1, expectedUpdatedAt: "2026-12-28T04:00:00Z" },
          { itemId: ITEM_1, expectedUpdatedAt: "2026-12-28T04:00:00Z" },
          { itemId: ITEM_2, expectedUpdatedAt: null },
        ],
        status: "temporarily_unavailable",
        availabilityMessage: "Service temporarily unavailable",
      },
      now
    );
    assert.equal(bulk.ok, true);
    assert.equal(bulk.data.items.length, 2);

    assert.match(
      validationMod.mapAvailabilityMutationError({ code: "40001" }),
      /Another session/i
    );
    assert.match(
      validationMod.mapAvailabilityMutationError({
        code: "42501",
        message: "One or more selected items do not belong to this shop",
      }),
      /No items were updated/i
    );
    assert.match(
      validationMod.mapAvailabilityMutationError({
        code: "23514",
        message: "Restore archived shop before modifying item availability",
      }),
      /archived/i
    );
  });
});

describe("Step 25: server availability cores authorization & concurrency", () => {
  const now = ist("2026-12-28T12:00:00");

  function makeDeps(overrides = {}) {
    const rpcCalls = [];
    const revalidations = [];
    return {
      rpcCalls,
      revalidations,
      deps: {
        isAuthReady: true,
        userId: "keeper-1",
        context: {
          user_id: "keeper-1",
          role: "shopkeeper",
          account_status: "active",
          assignments: [
            {
              shop_id: SHOP_A,
              assignment_role: "manager",
              publication_status: "published",
            },
          ],
        },
        client: {
          rpc: async (fn, args) => {
            rpcCalls.push({ fn, args });
            return {
              data: {
                updatedCount: Array.isArray(args.target_items)
                  ? args.target_items.length
                  : 1,
                availabilityStatus: args.new_status,
                updatedAt: now.toISOString(),
                availabilityUpdatedAt: now.toISOString(),
              },
              error: null,
            };
          },
          getShopSlug: async () => "nitr-canteen",
        },
        revalidate: (id, slug) => revalidations.push({ id, slug }),
        now,
        ...overrides,
      },
    };
  }

  it("denies unauthenticated, student, unassigned, archived-shop, and suspended callers before RPC", async () => {
    const deniedScenarios = [
      { label: "unauthenticated", userId: null, context: null },
      {
        label: "student",
        context: {
          user_id: "u1",
          role: "student",
          account_status: "active",
          assignments: [],
        },
      },
      {
        label: "unassigned keeper",
        context: {
          user_id: "u2",
          role: "shopkeeper",
          account_status: "active",
          assignments: [
            {
              shop_id: SHOP_B,
              assignment_role: "manager",
              publication_status: "published",
            },
          ],
        },
      },
      {
        label: "archived shop",
        context: {
          user_id: "u3",
          role: "shopkeeper",
          account_status: "active",
          assignments: [
            {
              shop_id: SHOP_A,
              assignment_role: "manager",
              publication_status: "archived",
            },
          ],
        },
      },
      {
        label: "suspended keeper",
        context: {
          user_id: "u4",
          role: "shopkeeper",
          account_status: "suspended",
          assignments: [
            {
              shop_id: SHOP_A,
              assignment_role: "manager",
              publication_status: "published",
            },
          ],
        },
      },
    ];

    for (const sc of deniedScenarios) {
      const { deps, rpcCalls } = makeDeps(sc);
      const single = await coresMod.updateItemAvailabilityCore(
        { shopId: SHOP_A, itemId: ITEM_1, status: "out_of_stock" },
        deps
      );
      assert.equal(single.ok, false, `${sc.label} single must fail`);
      assert.equal(rpcCalls.length, 0);

      const bulk = await coresMod.bulkUpdateItemsAvailabilityCore(
        {
          shopId: SHOP_A,
          items: [{ itemId: ITEM_1 }],
          status: "out_of_stock",
        },
        deps
      );
      assert.equal(bulk.ok, false, `${sc.label} bulk must fail`);
      assert.equal(rpcCalls.length, 0);
    }
  });

  it("allows assigned shopkeeper and active admin, and surfaces 40001 concurrency conflicts", async () => {
    const { deps, rpcCalls, revalidations } = makeDeps();
    const single = await coresMod.updateItemAvailabilityCore(
      {
        shopId: SHOP_A,
        itemId: ITEM_1,
        status: "out_of_stock",
        availabilityMessage: "Sold out for today",
        expectedUpdatedAt: "2026-12-28T06:00:00.000Z",
        checkConcurrency: true,
      },
      deps
    );
    assert.equal(single.ok, true);
    assert.equal(rpcCalls[0].fn, "update_catalog_item_availability");
    assert.deepEqual(revalidations, [{ id: SHOP_A, slug: "nitr-canteen" }]);

    // Active admin bulk update on any shop
    const admin = makeDeps({
      context: {
        user_id: "admin-1",
        role: "admin",
        account_status: "active",
        assignments: [],
      },
    });
    const bulkRes = await coresMod.bulkUpdateItemsAvailabilityCore(
      {
        shopId: SHOP_B,
        items: [{ itemId: ITEM_1 }, { itemId: ITEM_2 }],
        status: "available",
        changeSource: "admin",
      },
      admin.deps
    );
    assert.equal(bulkRes.ok, true);
    assert.equal(bulkRes.updatedCount, 2);
    assert.equal(admin.rpcCalls[0].fn, "bulk_update_catalog_availability");

    // Concurrency conflict
    const conflict = makeDeps({
      client: {
        rpc: async () => ({
          data: null,
          error: {
            code: "40001",
            message: "Availability conflict: item was modified by another session.",
          },
        }),
      },
    });
    const conflictRes = await coresMod.updateItemAvailabilityCore(
      {
        shopId: SHOP_A,
        itemId: ITEM_1,
        status: "available",
        checkConcurrency: true,
      },
      conflict.deps
    );
    assert.equal(conflictRes.ok, false);
    assert.equal(conflictRes.code, "40001");
  });
});
