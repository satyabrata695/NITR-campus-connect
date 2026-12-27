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

const effectiveMod = loadTsModule("src/features/shops/lib/effective-status.ts");
const validationMod = loadTsModule(
  "src/features/status/lib/status-validation.ts"
);
const coresMod = loadTsModule("src/features/status/lib/status-cores.ts");
const filtersMod = loadTsModule("src/features/shops/lib/public-filters.ts");

function ist(isoNoOffset) {
  return new Date(`${isoNoOffset}+05:30`);
}

function makeHour(dayOfWeek, opensAt, closesAt, options = {}) {
  return {
    id: `h-${dayOfWeek}-${opensAt ?? "closed"}`,
    dayOfWeek,
    isClosed: Boolean(options.isClosed),
    opensAt: options.isClosed ? null : opensAt,
    closesAt: options.isClosed ? null : closesAt,
    closesNextDay: Boolean(options.closesNextDay),
    sortOrder: options.sortOrder ?? 0,
    note: options.note ?? null,
  };
}

function makeException(exceptionDate, opensAt, closesAt, options = {}) {
  return {
    id: `e-${exceptionDate}-${opensAt ?? "closed"}`,
    exceptionDate,
    isClosed: Boolean(options.isClosed),
    opensAt: options.isClosed ? null : opensAt,
    closesAt: options.isClosed ? null : closesAt,
    closesNextDay: Boolean(options.closesNextDay),
    sortOrder: options.sortOrder ?? 0,
    reason: options.reason ?? null,
  };
}

const SHOP_A = "11111111-1111-4111-8111-111111111111";
const SHOP_B = "22222222-2222-4222-8222-222222222222";

describe("Step 24: effective status precedence, freshness & nextTransitionIso", () => {
  it("distinguishes manually confirmed Open/Closed/Temporarily unavailable with relative freshness", () => {
    const now = ist("2026-12-28T13:05:00");
    const updated5mAgo = ist("2026-12-28T13:00:00").toISOString();
    const expires2h = ist("2026-12-28T15:05:00").toISOString();

    const openRes = effectiveMod.resolveEffectiveShopStatus({
      liveStatus: {
        status: "open",
        statusMessage: null,
        updatedAt: updated5mAgo,
        expiresAt: expires2h,
      },
      businessHours: [],
      exceptions: [],
      now,
    });
    assert.equal(openRes.status, "open");
    assert.equal(openRes.isConfirmed, true);
    assert.equal(openRes.label, "Confirmed open");
    assert.equal(openRes.freshnessLabel, "5 minutes ago");
    assert.equal(openRes.statusSummaryLine, "Open now — confirmed 5 minutes ago");

    const tempRes = effectiveMod.resolveEffectiveShopStatus({
      liveStatus: {
        status: "temporarily_closed",
        statusMessage: "Closed for lunch",
        updatedAt: updated5mAgo,
        expiresAt: expires2h,
      },
      businessHours: [makeHour(1, "08:00:00", "22:00:00")],
      exceptions: [],
      now,
    });
    assert.equal(tempRes.status, "temporarily_closed");
    assert.equal(tempRes.label, "Temporarily unavailable");
    assert.equal(
      tempRes.statusSummaryLine,
      "Temporarily unavailable — Closed for lunch"
    );
  });

  it("computes exact nextTransitionIso across daytime, midday break, overnight, and special dates", () => {
    // Monday 2026-12-28 11:00 IST, open 09:00-14:00 & 17:00-22:00
    const splitHours = [
      makeHour(1, "09:00:00", "14:00:00", { sortOrder: 0 }),
      makeHour(1, "17:00:00", "22:00:00", { sortOrder: 1 }),
    ];

    const morningOpen = effectiveMod.resolveEffectiveShopStatus({
      liveStatus: null,
      businessHours: splitHours,
      exceptions: [],
      now: ist("2026-12-28T11:00:00"),
    });
    assert.equal(morningOpen.status, "open");
    assert.equal(morningOpen.statusSummaryLine, "Scheduled to be open");
    assert.equal(
      morningOpen.nextTransitionIso,
      ist("2026-12-28T14:00:00").toISOString()
    );

    const middayBreak = effectiveMod.resolveEffectiveShopStatus({
      liveStatus: null,
      businessHours: splitHours,
      exceptions: [],
      now: ist("2026-12-28T15:00:00"),
    });
    assert.equal(middayBreak.status, "closed");
    assert.equal(middayBreak.schedulePhase, "between_sessions");
    assert.equal(
      middayBreak.nextTransitionIso,
      ist("2026-12-28T17:00:00").toISOString()
    );

    // Overnight Friday 21:00 -> Saturday 02:00 (next day)
    const overnightHours = [
      makeHour(5, "21:00:00", "02:00:00", { closesNextDay: true }),
    ];
    const fridayNight = effectiveMod.resolveEffectiveShopStatus({
      liveStatus: null,
      businessHours: overnightHours,
      exceptions: [],
      now: ist("2026-12-25T22:30:00"), // Friday
    });
    assert.equal(fridayNight.status, "open");
    assert.equal(
      fridayNight.nextTransitionIso,
      ist("2026-12-26T02:00:00").toISOString()
    );

    const satEarly = effectiveMod.resolveEffectiveShopStatus({
      liveStatus: null,
      businessHours: overnightHours,
      exceptions: [],
      now: ist("2026-12-26T01:15:00"), // Saturday 1:15 AM carryover
    });
    assert.equal(satEarly.status, "open");
    assert.equal(
      satEarly.nextTransitionIso,
      ist("2026-12-26T02:00:00").toISOString()
    );
  });

  it("reverts automatically to special schedule when manual override expires", () => {
    const now = ist("2026-12-28T14:00:00");
    const res = effectiveMod.resolveEffectiveShopStatus({
      liveStatus: {
        status: "open",
        statusMessage: "Briefly opened early",
        updatedAt: ist("2026-12-28T11:00:00").toISOString(),
        expiresAt: ist("2026-12-28T13:30:00").toISOString(), // expired 30m ago
      },
      businessHours: [makeHour(1, "08:00:00", "22:00:00")],
      exceptions: [
        makeException("2026-12-28", null, null, {
          isClosed: true,
          reason: "Institute holiday",
        }),
      ],
      now,
    });
    assert.equal(res.status, "closed");
    assert.equal(res.isConfirmed, false);
    assert.equal(res.source, "exception");
    assert.equal(res.message, "Institute holiday");
  });

  it("formats relative freshness across seconds, minutes, hours, and >=24h", () => {
    const now = ist("2026-12-28T16:00:00");
    assert.equal(
      effectiveMod.formatRelativeFreshness(
        ist("2026-12-28T15:59:40").toISOString(),
        now
      ),
      "just now"
    );
    assert.equal(
      effectiveMod.formatRelativeFreshness(
        ist("2026-12-28T15:59:00").toISOString(),
        now
      ),
      "1 minute ago"
    );
    assert.equal(
      effectiveMod.formatRelativeFreshness(
        ist("2026-12-28T15:45:00").toISOString(),
        now
      ),
      "15 minutes ago"
    );
    assert.equal(
      effectiveMod.formatRelativeFreshness(
        ist("2026-12-28T13:00:00").toISOString(),
        now
      ),
      "3 hours ago"
    );
    assert.match(
      effectiveMod.formatRelativeFreshness(
        ist("2026-12-26T10:00:00").toISOString(),
        now
      ),
      /IST$/
    );
  });
});

describe("Step 24: override duration, 72h cap, >12h confirmation & message validation", () => {
  it("resolves 30m, 1h, 2h, next_transition, and custom IST date+time accurately", () => {
    const now = ist("2026-12-28T10:00:00");

    const r30 = validationMod.resolveOverrideExpiryIso({ preset: "30m", now });
    assert.equal(r30.ok, true);
    assert.equal(r30.expiresAtIso, ist("2026-12-28T10:30:00").toISOString());
    assert.equal(r30.requiresLongConfirmation, false);

    const rNext = validationMod.resolveOverrideExpiryIso({
      preset: "next_transition",
      nextTransitionIso: ist("2026-12-28T18:00:00").toISOString(),
      now,
    });
    assert.equal(rNext.ok, true);
    assert.equal(rNext.durationHours, 8);
    assert.equal(rNext.requiresLongConfirmation, false);

    // Custom 24h override -> valid, requires explicit long-override confirmation (>12h)
    const rLong = validationMod.resolveOverrideExpiryIso({
      preset: "custom",
      customDateIso: "2026-12-29",
      customTime: "10:00",
      now,
    });
    assert.equal(rLong.ok, true);
    assert.equal(rLong.durationHours, 24);
    assert.equal(rLong.requiresLongConfirmation, true);

    // Custom > 72h -> rejected
    const rTooLong = validationMod.resolveOverrideExpiryIso({
      preset: "custom",
      customDateIso: "2027-01-02",
      customTime: "10:00",
      now,
    });
    assert.equal(rTooLong.ok, false);
    assert.match(rTooLong.error, /72 hours/);

    // Custom in the past -> rejected
    const rPast = validationMod.resolveOverrideExpiryIso({
      preset: "custom",
      customDateIso: "2026-12-28",
      customTime: "09:30",
      now,
    });
    assert.equal(rPast.ok, false);
    assert.match(rPast.error, /5 minutes/);
  });

  it("enforces explicit confirmation for overrides > 12h and bounds public messages to 160 chars", () => {
    const now = ist("2026-12-28T10:00:00");
    const longExpiry = ist("2026-12-29T10:00:00").toISOString(); // 24h

    const unconfirmed = validationMod.validateSetLiveStatusInput(
      {
        shopId: SHOP_A,
        status: "closed",
        expiresAtIso: longExpiry,
        confirmLongOverride: false,
      },
      now
    );
    assert.equal(unconfirmed.ok, false);
    assert.match(unconfirmed.error, /12 hours/);

    const confirmed = validationMod.validateSetLiveStatusInput(
      {
        shopId: SHOP_A,
        status: "temporarily_closed",
        statusMessage: "  Closed\u0007 for\t maintenance  ",
        expiresAtIso: longExpiry,
        confirmLongOverride: true,
      },
      now
    );
    assert.equal(confirmed.ok, true);
    assert.equal(confirmed.data.statusMessage, "Closed for maintenance");

    const tooLongMsg = validationMod.validateSetLiveStatusInput(
      {
        shopId: SHOP_A,
        status: "open",
        statusMessage: "a".repeat(161),
        expiresAtIso: ist("2026-12-28T12:00:00").toISOString(),
      },
      now
    );
    assert.equal(tooLongMsg.ok, false);
    assert.match(tooLongMsg.error, /160/);
  });

  it("maps PostgreSQL conflict, authorization, and archived-shop error codes cleanly", () => {
    assert.match(
      validationMod.mapStatusMutationError({ code: "40001" }),
      /Another session/i
    );
    assert.match(
      validationMod.mapStatusMutationError({ code: "42501" }),
      /not authorized/i
    );
    assert.match(
      validationMod.mapStatusMutationError({
        code: "23514",
        message: "Restore archived shop before modifying live status",
      }),
      /archived/i
    );
  });
});

describe("Step 24: server cores authorization, concurrency, and public open-now filter", () => {
  const now = ist("2026-12-28T12:00:00");
  const validExpiry = ist("2026-12-28T14:00:00").toISOString();

  function makeDeps(overrides = {}) {
    const rpcCalls = [];
    const revalidations = [];
    return {
      rpcCalls,
      revalidations,
      deps: {
        isAuthReady: true,
        userId: "user-1",
        context: {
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
        },
        client: {
          rpc: async (fn, args) => {
            rpcCalls.push({ fn, args });
            return {
              data: {
                shopId: args.target_shop,
                status: args.new_status ?? "unknown",
                updatedAt: now.toISOString(),
                expiresAt: args.new_expires_at ?? null,
              },
              error: null,
            };
          },
          getShopSlug: async () => "campus-cafe",
        },
        revalidate: (id, slug) => revalidations.push({ id, slug }),
        now,
        ...overrides,
      },
    };
  }

  it("blocks unauthenticated, student, unassigned, archived, and suspended callers before invoking RPC", async () => {
    const scenarios = [
      { label: "unauthenticated", userId: null, context: null },
      {
        label: "student",
        context: {
          user_id: "user-1",
          role: "student",
          account_status: "active",
          assignments: [],
        },
      },
      {
        label: "unassigned shopkeeper",
        context: {
          user_id: "user-1",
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
        label: "archived shop assignment",
        context: {
          user_id: "user-1",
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
        label: "suspended shopkeeper",
        context: {
          user_id: "user-1",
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

    for (const sc of scenarios) {
      const { deps, rpcCalls } = makeDeps(sc);
      const setRes = await coresMod.setShopLiveStatusCore(
        {
          shopId: SHOP_A,
          status: "open",
          expiresAtIso: validExpiry,
        },
        deps
      );
      assert.equal(setRes.ok, false, `${sc.label} set must fail`);
      assert.equal(rpcCalls.length, 0, `${sc.label} must not call RPC`);

      const clrRes = await coresMod.clearShopLiveStatusCore(
        { shopId: SHOP_A },
        deps
      );
      assert.equal(clrRes.ok, false, `${sc.label} clear must fail`);
      assert.equal(rpcCalls.length, 0, `${sc.label} clear must not call RPC`);
    }
  });

  it("allows assigned shopkeeper and active admin, and surfaces 40001 concurrency conflicts", async () => {
    const { deps, rpcCalls, revalidations } = makeDeps();
    const res = await coresMod.setShopLiveStatusCore(
      {
        shopId: SHOP_A,
        status: "temporarily_closed",
        statusMessage: "Closed for lunch",
        expiresAtIso: validExpiry,
        changeSource: "workspace",
        expectedUpdatedAt: "2026-12-28T06:00:00.000Z",
        checkConcurrency: true,
      },
      deps
    );
    assert.equal(res.ok, true);
    assert.equal(rpcCalls.length, 1);
    assert.equal(rpcCalls[0].fn, "set_shop_live_status");
    assert.equal(rpcCalls[0].args.check_concurrency, true);
    assert.deepEqual(revalidations, [{ id: SHOP_A, slug: "campus-cafe" }]);

    // Admin clearing any shop
    const admin = makeDeps({
      context: {
        user_id: "admin-1",
        role: "admin",
        account_status: "active",
        assignments: [],
      },
    });
    const clearRes = await coresMod.clearShopLiveStatusCore(
      { shopId: SHOP_B, changeSource: "admin" },
      admin.deps
    );
    assert.equal(clearRes.ok, true);
    assert.equal(admin.rpcCalls[0].fn, "clear_shop_live_status");

    // Concurrency conflict from RPC
    const conflict = makeDeps({
      client: {
        rpc: async () => ({
          data: null,
          error: {
            code: "40001",
            message: "Status conflict: another session updated live status.",
          },
        }),
      },
    });
    const conflictRes = await coresMod.setShopLiveStatusCore(
      {
        shopId: SHOP_A,
        status: "open",
        expiresAtIso: validExpiry,
        checkConcurrency: true,
      },
      conflict.deps
    );
    assert.equal(conflictRes.ok, false);
    assert.equal(conflictRes.code, "40001");
  });

  it("excludes temporarily_closed and closed shops from public Open-now filter", () => {
    const makeShop = (slug, status) => ({
      id: slug,
      slug,
      name: slug,
      shopType: "restaurant",
      shopTypeLabel: "Restaurant",
      catalogMode: "menu",
      shortDescription: null,
      zone: null,
      locationDescription: null,
      primaryCategory: null,
      categories: [],
      priceRange: null,
      priceRangeLabel: null,
      startingPrice: null,
      startingPriceCurrency: "INR",
      offeringsPreview: [],
      isFeatured: false,
      effectiveStatus: { status },
      coverImage: null,
      createdAt: "2026-12-28T00:00:00Z",
      updatedAt: "2026-12-28T00:00:00Z",
    });

    const shops = [
      makeShop("confirmed-open", "open"),
      makeShop("temp-unavail", "temporarily_closed"),
      makeShop("confirmed-closed", "closed"),
      makeShop("unknown-hours", "unknown"),
    ];
    const openOnly = filtersMod.filterAndSortPublicShops(
      shops,
      filtersMod.parsePublicDirectoryParams({ status: "open" })
    );
    assert.deepEqual(
      openOnly.map((s) => s.slug),
      ["confirmed-open"]
    );

    const tempOnly = filtersMod.filterAndSortPublicShops(
      shops,
      filtersMod.parsePublicDirectoryParams({ status: "temporarily_unavailable" })
    );
    assert.deepEqual(
      tempOnly.map((s) => s.slug),
      ["temp-unavail"]
    );
  });
});
