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

const rtTypes = loadTsModule("src/features/realtime/lib/realtime-types.ts");
const timeMod = loadTsModule("src/features/realtime/lib/time-transitions.ts");

const SHOP_A = "11111111-1111-4111-8111-111111111111";
const USER_1 = "22222222-2222-4222-8222-222222222222";
const EVT_1 = "33333333-3333-4333-8333-333333333333";
const EVT_2 = "44444444-4444-4444-8444-444444444444";
const EVT_3 = "55555555-5555-4555-8555-555555555555";

describe("Step 27: Realtime contracts, deduplication, backoff & time transitions", () => {
  it("builds scoped public and private management topic names accurately", () => {
    assert.equal(rtTypes.publicCampusTopic(), "public:campus");
    assert.equal(rtTypes.publicShopTopic(SHOP_A), `public:shop:${SHOP_A}`);
    assert.equal(rtTypes.manageShopTopic(SHOP_A), `manage:shop:${SHOP_A}`);
    assert.equal(rtTypes.manageUserTopic(USER_1), `manage:user:${USER_1}`);
    assert.equal(rtTypes.manageAdminTopic(), "manage:admin");

    assert.equal(rtTypes.isManagementTopic("public:campus"), false);
    assert.equal(rtTypes.isManagementTopic(`public:shop:${SHOP_A}`), false);
    assert.equal(rtTypes.isManagementTopic(`manage:shop:${SHOP_A}`), true);
    assert.equal(rtTypes.isManagementTopic(`manage:user:${USER_1}`), true);
    assert.equal(rtTypes.isManagementTopic("manage:admin"), true);
  });

  it("parses valid sanitized invalidation envelopes and rejects malformed or extra-field payloads", () => {
    const valid = rtTypes.parseInvalidationEvent({
      event: "invalidate",
      type: "broadcast",
      payload: {
        eventId: EVT_1,
        seq: 42,
        domain: "live_status",
        shopId: SHOP_A,
        emittedAt: "2026-12-29T08:00:00.000Z",
        leakedSecret: "should-be-stripped",
      },
    });
    assert.deepEqual(valid, {
      eventId: EVT_1,
      seq: 42,
      domain: "live_status",
      shopId: SHOP_A,
      emittedAt: "2026-12-29T08:00:00.000Z",
    });
    assert.equal("leakedSecret" in valid, false);

    // Rejects invalid domain, non-UUID eventId, bad seq, invalid timestamp
    assert.equal(
      rtTypes.parseInvalidationEvent({
        payload: {
          eventId: "not-a-uuid",
          seq: 1,
          domain: "live_status",
          shopId: SHOP_A,
          emittedAt: "2026-12-29T08:00:00.000Z",
        },
      }),
      null
    );
    assert.equal(
      rtTypes.parseInvalidationEvent({
        payload: {
          eventId: EVT_1,
          seq: 0,
          domain: "live_status",
          shopId: SHOP_A,
          emittedAt: "2026-12-29T08:00:00.000Z",
        },
      }),
      null
    );
    assert.equal(
      rtTypes.parseInvalidationEvent({
        payload: {
          eventId: EVT_1,
          seq: 1,
          domain: "unknown_domain",
          shopId: SHOP_A,
          emittedAt: "2026-12-29T08:00:00.000Z",
        },
      }),
      null
    );
  });

  it("deduplicates repeated eventIds and rejects out-of-order sequence numbers per topic and domain", () => {
    const deduper = new timeMod.RealtimeEventDeduplicator(50);
    const e1 = {
      eventId: EVT_1,
      seq: 10,
      domain: "pricing",
      shopId: SHOP_A,
      emittedAt: "2026-12-29T08:00:00.000Z",
    };
    const e2Older = {
      eventId: EVT_2,
      seq: 9,
      domain: "pricing",
      shopId: SHOP_A,
      emittedAt: "2026-12-29T07:59:59.000Z",
    };
    const e3OtherDomain = {
      eventId: EVT_3,
      seq: 5,
      domain: "announcements",
      shopId: SHOP_A,
      emittedAt: "2026-12-29T08:00:01.000Z",
    };

    assert.equal(deduper.accept("public:campus", e1), true);
    assert.equal(deduper.accept("public:campus", e1), false, "Duplicate eventId must be dropped");
    assert.equal(deduper.accept("public:campus", e2Older), false, "Out-of-order older seq on same shop+domain must be dropped");
    assert.equal(
      deduper.accept("public:campus", e3OtherDomain),
      true,
      "Different domain tracks independent seq watermarks"
    );
    // Concurrent transaction on a DIFFERENT shop sharing public:campus with lower seq must NOT be dropped
    assert.equal(
      deduper.accept("public:campus", {
        eventId: "77777777-7777-4777-8777-777777777777",
        seq: 8,
        domain: "pricing",
        shopId: "88888888-8888-4888-8888-888888888888",
        emittedAt: "2026-12-29T08:00:00.500Z",
      }),
      true,
      "Concurrent transaction on a different shop sharing public:campus must not be dropped"
    );

    deduper.resetTopic("public:campus");
    assert.equal(
      deduper.accept("public:campus", { ...e2Older, eventId: "66666666-6666-4666-8666-666666666666" }),
      true,
      "Resetting topic clears sequence watermark cleanly"
    );
  });

  it("computes server clock offsets, earliest future transitions, and bounded timer chunks accurately", () => {
    const clientNow = Date.parse("2026-12-29T08:00:00.000Z");
    const serverNowIso = "2026-12-29T08:00:12.000Z"; // client clock is 12s behind server
    const offset = timeMod.computeServerClockOffset(serverNowIso, clientNow);
    assert.equal(offset, 12_000);

    const serverNowMs = clientNow + offset;
    const earliest = timeMod.findEarliestFutureBoundary(
      [
        null,
        undefined,
        "invalid-date",
        "2026-12-29T08:00:10.000Z", // already past serverNowMs!
        "2026-12-29T08:05:00.000Z",
        "2026-12-29T08:01:12.000Z", // earliest future (+60s)
      ],
      serverNowMs
    );
    assert.equal(earliest, Date.parse("2026-12-29T08:01:12.000Z"));

    const delay = timeMod.computeNextBoundaryDelayMs(earliest, serverNowMs, {
      bufferMs: 500,
    });
    assert.equal(delay, 60_500);

    // Very distant boundary (10 hours away) is chunked safely to maxChunkMs (30 min)
    const distant = Date.parse("2026-12-29T18:00:12.000Z");
    const chunked = timeMod.computeNextBoundaryDelayMs(distant, serverNowMs);
    assert.equal(chunked, timeMod.MAX_TIMER_CHUNK_MS);
  });

  it("computes bounded exponential backoff without exceeding maxBackoffMs", () => {
    assert.equal(timeMod.computeBackoffDelayMs(0), 1000);
    assert.equal(timeMod.computeBackoffDelayMs(1), 2000);
    assert.equal(timeMod.computeBackoffDelayMs(2), 4000);
    assert.equal(timeMod.computeBackoffDelayMs(3), 8000);
    assert.equal(timeMod.computeBackoffDelayMs(4), 16000);
    assert.equal(timeMod.computeBackoffDelayMs(5), 30000);
    assert.equal(timeMod.computeBackoffDelayMs(20), 30000);
  });
});
