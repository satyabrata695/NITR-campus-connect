const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");
const ts = require("typescript");

function loadTsModule(relativePath) {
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
  const fn = new Function("exports", "require", "module", outputText);
  fn(mod.exports, require, mod);
  return mod.exports;
}

const {
  resolveEffectiveShopStatus,
  getCampusLocalNow,
  formatDbSessionLabel,
} = loadTsModule("src/features/shops/lib/effective-status.ts");

const {
  parsePublicDirectoryParams,
  buildPublicDirectoryQueryString,
  filterAndSortPublicShops,
} = loadTsModule("src/features/shops/lib/public-filters.ts");

// Helper: create Date from IST wall clock time ("YYYY-MM-DDTHH:MM:SS+05:30")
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

describe("Step 12: effective operating status (Asia/Kolkata)", () => {
  it("computes local IST date and day-of-week accurately regardless of UTC date boundary", () => {
    // 2026-12-20 01:15 IST = 2026-12-19 19:45 UTC (Sunday in IST, Saturday in UTC)
    const local = getCampusLocalNow(ist("2026-12-20T01:15:00"));
    assert.equal(local.dateIso, "2026-12-20");
    assert.equal(local.yesterdayDateIso, "2026-12-19");
    assert.equal(local.dayOfWeek, 0); // Sunday
    assert.equal(local.yesterdayDayOfWeek, 6); // Saturday
    assert.equal(local.secondsSinceMidnight, 3600 + 15 * 60);
  });

  it("returns unknown (never closed) when regular hours are missing and no override exists", () => {
    const result = resolveEffectiveShopStatus({
      liveStatus: null,
      businessHours: [],
      exceptions: [],
      now: ist("2026-12-21T11:00:00"),
    });
    assert.equal(result.status, "unknown");
    assert.equal(result.isConfirmed, false);
    assert.equal(result.source, "unknown");
  });

  it("lets an active manual override win and marks it confirmed", () => {
    const result = resolveEffectiveShopStatus({
      liveStatus: {
        status: "busy",
        statusMessage: "Lunch rush — 15 min wait",
        updatedAt: "2026-12-21T06:00:00Z",
        expiresAt: "2026-12-21T10:00:00Z",
      },
      businessHours: [makeHour(1, "08:00:00", "22:00:00")],
      exceptions: [],
      now: new Date("2026-12-21T07:00:00Z"),
    });
    assert.equal(result.status, "busy");
    assert.equal(result.isConfirmed, true);
    assert.equal(result.source, "manual");
    assert.equal(result.label, "Busy now");
  });

  it("ignores an expired manual override and falls back to schedule", () => {
    const result = resolveEffectiveShopStatus({
      liveStatus: {
        status: "temporarily_closed",
        statusMessage: "Power cut",
        updatedAt: "2026-12-21T04:00:00Z",
        expiresAt: "2026-12-21T05:00:00Z",
      },
      businessHours: [makeHour(1, "08:00:00", "22:00:00")],
      exceptions: [],
      now: ist("2026-12-21T12:00:00"), // 06:30Z > 05:00Z
    });
    assert.equal(result.status, "open");
    assert.equal(result.isConfirmed, false);
    assert.equal(result.source, "schedule");
    assert.equal(result.label, "Expected open");
  });

  it("ignores a manual override with status 'unknown'", () => {
    const result = resolveEffectiveShopStatus({
      liveStatus: {
        status: "unknown",
        statusMessage: null,
        updatedAt: "2026-12-21T05:00:00Z",
        expiresAt: null,
      },
      businessHours: [makeHour(1, "08:00:00", "22:00:00")],
      exceptions: [],
      now: ist("2026-12-21T07:00:00"),
    });
    assert.equal(result.status, "closed");
    assert.equal(result.source, "schedule");
  });

  it("supports multiple daily opening sessions and detects midday gaps as expected closed", () => {
    const hours = [
      makeHour(1, "08:00:00", "14:00:00", { sortOrder: 0 }),
      makeHour(1, "17:00:00", "22:00:00", { sortOrder: 1 }),
    ];
    assert.equal(
      resolveEffectiveShopStatus({
        liveStatus: null,
        businessHours: hours,
        exceptions: [],
        now: ist("2026-12-21T10:30:00"),
      }).status,
      "open"
    );
    assert.equal(
      resolveEffectiveShopStatus({
        liveStatus: null,
        businessHours: hours,
        exceptions: [],
        now: ist("2026-12-21T15:30:00"),
      }).status,
      "closed"
    );
    assert.equal(
      resolveEffectiveShopStatus({
        liveStatus: null,
        businessHours: hours,
        exceptions: [],
        now: ist("2026-12-21T19:00:00"),
      }).status,
      "open"
    );
  });

  it("supports overnight sessions across the Saturday->Sunday week boundary", () => {
    const hours = [
      makeHour(6, "21:00:00", "02:00:00", { closesNextDay: true }),
      // Sunday has no row -> still open at 01:15 AM from Saturday carryover, unknown later
    ];
    const earlySunday = resolveEffectiveShopStatus({
      liveStatus: null,
      businessHours: hours,
      exceptions: [],
      now: ist("2026-12-20T01:15:00"),
    });
    assert.equal(earlySunday.status, "open");
    assert.equal(earlySunday.source, "schedule");

    const sundayNoon = resolveEffectiveShopStatus({
      liveStatus: null,
      businessHours: hours,
      exceptions: [],
      now: ist("2026-12-20T12:00:00"),
    });
    assert.equal(sundayNoon.status, "unknown");
    assert.match(formatDbSessionLabel(hours[0]), /\(next day\)/);
  });

  it("replaces regular hours AND carryover when a dated exception exists today", () => {
    const hours = [
      makeHour(0, "20:00:00", "02:00:00", { closesNextDay: true }), // Sun overnight
      makeHour(1, "08:00:00", "22:00:00"), // Mon regular
    ];
    const exceptions = [
      makeException("2026-12-21", null, null, {
        isClosed: true,
        reason: "Campus holiday maintenance",
      }),
    ];
    const result = resolveEffectiveShopStatus({
      liveStatus: null,
      businessHours: hours,
      exceptions,
      now: ist("2026-12-21T01:00:00"), // would have been open via Sun carryover
    });
    assert.equal(result.status, "closed");
    assert.equal(result.source, "exception");
    assert.equal(result.message, "Campus holiday maintenance");
  });

  it("supports carryover from yesterday's overnight exception when today has no exception", () => {
    const exceptions = [
      makeException("2026-12-20", "18:00:00", "01:30:00", {
        closesNextDay: true,
        reason: "Festival night extension",
      }),
    ];
    const result = resolveEffectiveShopStatus({
      liveStatus: null,
      businessHours: [],
      exceptions,
      now: ist("2026-12-21T01:00:00"),
    });
    assert.equal(result.status, "open");
    assert.equal(result.source, "exception");
  });
});

describe("Step 12: public directory URL params, filtering & sorting", () => {
  it("parses and sanitizes URL params and preserves legacy status alias", () => {
    const parsed = parsePublicDirectoryParams({
      q: "  Coffee  ",
      category: "cafes-snacks",
      status: "temporarily_unavailable",
      price: "budget",
      location: "../bad!",
      type: "cafe-canteen",
      sort: "price-asc",
      page: "0",
    });
    assert.equal(parsed.q, "Coffee");
    assert.equal(parsed.category, "cafes-snacks");
    assert.equal(parsed.status, "temporarily_closed");
    assert.equal(parsed.price, "budget");
    assert.equal(parsed.location, "all");
    assert.equal(parsed.type, "cafe-canteen");
    assert.equal(parsed.sort, "price-asc");
    assert.equal(parsed.page, 1);

    assert.equal(
      buildPublicDirectoryQueryString(parsed),
      "?q=Coffee&category=cafes-snacks&status=temporarily_closed&price=budget&type=cafe-canteen&sort=price-asc"
    );
  });

  it("treats null startingPrice as enquiry-only (sorts last in price-asc, never as Rs 0)", () => {
    const base = {
      shopType: "restaurant",
      shopTypeLabel: "Restaurant",
      catalogMode: "menu",
      shortDescription: null,
      zone: { id: "z1", slug: "central", name: "Central" },
      locationDescription: null,
      primaryCategory: { id: "c1", slug: "food", name: "Food" },
      categories: [{ id: "c1", slug: "food", name: "Food", isPrimary: true }],
      priceRange: "budget",
      priceRangeLabel: "₹",
      startingPriceCurrency: "INR",
      offeringsPreview: [],
      isFeatured: false,
      coverImage: null,
      createdAt: "2026-12-20T00:00:00Z",
      updatedAt: "2026-12-20T00:00:00Z",
    };

    const shops = [
      {
        ...base,
        id: "1",
        slug: "enquiry",
        name: "Enquiry Shop",
        startingPrice: null,
        effectiveStatus: { status: "open" },
      },
      {
        ...base,
        id: "2",
        slug: "cheap",
        name: "Tea Stall",
        startingPrice: 15,
        effectiveStatus: { status: "busy" },
      },
      {
        ...base,
        id: "3",
        slug: "mid",
        name: "Meal House",
        startingPrice: 80,
        effectiveStatus: { status: "closed" },
      },
    ];

    const sortedByPrice = filterAndSortPublicShops(
      shops,
      parsePublicDirectoryParams({ sort: "price-asc" })
    );
    assert.deepEqual(
      sortedByPrice.map((s) => s.slug),
      ["cheap", "mid", "enquiry"]
    );

    const openOnly = filterAndSortPublicShops(
      shops,
      parsePublicDirectoryParams({ status: "open" })
    );
    assert.deepEqual(
      openOnly.map((s) => s.slug).sort(),
      ["cheap", "enquiry"]
    );
  });
});
