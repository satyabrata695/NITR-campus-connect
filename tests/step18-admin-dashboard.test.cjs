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

const helpers = load("src/features/admin/lib/dashboard-helpers.ts");

test("parsePositivePage handles missing, invalid, negative, and large inputs", () => {
  assert.equal(helpers.parsePositivePage(undefined), 1);
  assert.equal(helpers.parsePositivePage(""), 1);
  assert.equal(helpers.parsePositivePage("0"), 1);
  assert.equal(helpers.parsePositivePage("-5"), 1);
  assert.equal(helpers.parsePositivePage("abc"), 1);
  assert.equal(helpers.parsePositivePage("3"), 3);
  assert.equal(helpers.parsePositivePage("999999"), 10000);
});

test("sanitizeSearchQuery strips PostgREST filter metacharacters and caps length", () => {
  assert.equal(helpers.sanitizeSearchQuery(undefined), "");
  assert.equal(helpers.sanitizeSearchQuery("   "), "");
  assert.equal(helpers.sanitizeSearchQuery("  Tea  House  "), "Tea House");
  assert.equal(helpers.sanitizeSearchQuery("a%b_c,d(e)f"), "a b c d e f");
  assert.equal(helpers.sanitizeSearchQuery("x".repeat(150)).length, 100);
});

test("computePagination computes exact bounds for empty, first, middle, last, and out-of-range pages", () => {
  const empty = helpers.computePagination(0, 1, 20);
  assert.deepEqual(empty, {
    page: 1,
    pageSize: 20,
    totalCount: 0,
    totalPages: 1,
    from: 0,
    to: 19,
    hasPrev: false,
    hasNext: false,
  });

  const first = helpers.computePagination(45, 1, 20);
  assert.equal(first.page, 1);
  assert.equal(first.totalPages, 3);
  assert.equal(first.from, 0);
  assert.equal(first.to, 19);
  assert.equal(first.hasPrev, false);
  assert.equal(first.hasNext, true);

  const middle = helpers.computePagination(45, 2, 20);
  assert.equal(middle.page, 2);
  assert.equal(middle.from, 20);
  assert.equal(middle.to, 39);
  assert.equal(middle.hasPrev, true);
  assert.equal(middle.hasNext, true);

  const clamped = helpers.computePagination(45, 99, 20);
  assert.equal(clamped.page, 3);
  assert.equal(clamped.from, 40);
  assert.equal(clamped.to, 59);
  assert.equal(clamped.hasPrev, true);
  assert.equal(clamped.hasNext, false);
});

test("getAdminEventMeta maps all known admin event types and handles unknown safely", () => {
  for (const type of helpers.ADMIN_EVENT_TYPES) {
    const meta = helpers.getAdminEventMeta(type);
    assert.ok(meta.label.length > 0);
    assert.ok(["success", "destructive", "info", "warning", "secondary"].includes(meta.variant));
  }
  assert.deepEqual(helpers.getAdminEventMeta("custom_future_event"), {
    label: "custom_future_event",
    variant: "secondary",
  });
});
