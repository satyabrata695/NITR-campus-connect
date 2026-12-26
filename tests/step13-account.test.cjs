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

const validation = load("src/features/student/lib/validation.ts");
const { updateProfileNameCore } = load(
  "src/features/student/lib/update-profile-name.ts",
  { "./validation": validation }
);

function form(values) {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
}

test("profileNameSchema trims valid names and rejects empty or oversized input", () => {
  assert.equal(validation.profileNameSchema.parse("  Aarav Sen  "), "Aarav Sen");
  assert.equal(validation.profileNameSchema.safeParse("   ").success, false);
  assert.equal(validation.profileNameSchema.safeParse("").success, false);
  assert.equal(
    validation.profileNameSchema.safeParse("A".repeat(121)).success,
    false
  );
  assert.equal(
    validation.profileNameSchema.safeParse("A".repeat(120)).success,
    true
  );
});

test("friendly role labels never present default student role as verified student", () => {
  const studentLabel = validation.getFriendlyRoleLabel("student");
  assert.equal(studentLabel, "Campus Member");
  assert.equal(/verified/i.test(studentLabel), false);
  assert.equal(validation.getFriendlyRoleLabel("contributor"), "Campus Contributor");
  assert.equal(validation.getFriendlyRoleLabel("shopkeeper"), "Shopkeeper");
  assert.equal(validation.getFriendlyRoleLabel("admin"), "Administrator");
});

test("getUserInitials computes initials from full name or falls back to email", () => {
  assert.equal(validation.getUserInitials("Aarav Sen", "a@example.com"), "AS");
  assert.equal(validation.getUserInitials("Priya", "p@example.com"), "PR");
  assert.equal(validation.getUserInitials("   ", "nitr@example.com"), "N");
  assert.equal(validation.getUserInitials(null, null), "U");
});

test("updateProfileNameCore rejects invalid names without calling persistence", async () => {
  let called = false;
  const result = await updateProfileNameCore(form({ fullName: "   " }), {
    getUser: async () => ({ id: "user-1" }),
    isAuthorizationReady: () => true,
    getAuthorizationContext: async () => ({ account_status: "active" }),
    persistFullName: async () => {
      called = true;
      return { updated: true };
    },
    revalidate: () => {},
  });
  assert.equal(result.ok, false);
  assert.equal(called, false);
});

test("updateProfileNameCore rejects unauthenticated and suspended users", async () => {
  const unauth = await updateProfileNameCore(form({ fullName: "Valid Name" }), {
    getUser: async () => null,
    isAuthorizationReady: () => true,
    getAuthorizationContext: async () => null,
    persistFullName: async () => ({ updated: true }),
    revalidate: () => {},
  });
  assert.equal(unauth.ok, false);

  const suspended = await updateProfileNameCore(
    form({ fullName: "Valid Name" }),
    {
      getUser: async () => ({ id: "user-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => ({ account_status: "suspended" }),
      persistFullName: async () => ({ updated: true }),
      revalidate: () => {},
    }
  );
  assert.equal(suspended.ok, false);
});

test("updateProfileNameCore persists only trimmed fullName and ignores injected privileged fields", async () => {
  const persisted = [];
  let revalidated = false;
  const result = await updateProfileNameCore(
    form({
      fullName: "  Meera Das  ",
      role: "admin",
      account_status: "active",
      id: "other-user-id",
      avatar_storage_path: "users/other/avatar/x.webp",
    }),
    {
      getUser: async () => ({ id: "user-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => ({ account_status: "active" }),
      persistFullName: async (userId, fullName) => {
        persisted.push({ userId, fullName });
        return { updated: true };
      },
      revalidate: () => {
        revalidated = true;
      },
    }
  );
  assert.equal(result.ok, true);
  assert.equal(result.fullName, "Meera Das");
  assert.deepEqual(persisted, [{ userId: "user-1", fullName: "Meera Das" }]);
  assert.equal(revalidated, true);
});

test("updateProfileNameCore returns safe error when persistence fails", async () => {
  const result = await updateProfileNameCore(form({ fullName: "Meera Das" }), {
    getUser: async () => ({ id: "user-1" }),
    isAuthorizationReady: () => true,
    getAuthorizationContext: async () => ({ account_status: "active" }),
    persistFullName: async () => {
      throw new Error("raw postgres permission detail");
    },
    revalidate: () => {},
  });
  assert.equal(result.ok, false);
  assert.equal(/postgres|permission/i.test(result.error ?? ""), false);
});
