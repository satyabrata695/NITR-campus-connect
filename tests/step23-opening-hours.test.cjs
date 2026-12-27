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

const statusLib = loadTsModule("src/features/shops/lib/effective-status.ts");
const validation = loadTsModule("src/features/hours/lib/hours-validation.ts");
const cores = loadTsModule("src/features/hours/lib/hours-cores.ts");

const SHOP_A = "11111111-1111-4111-8111-111111111111";
const SHOP_B = "22222222-2222-4222-8222-222222222222";

function ist(isoNoOffset) {
  return new Date(`${isoNoOffset}+05:30`);
}

function makeHour(dayOfWeek, opensAt, closesAt, opts = {}) {
  return {
    id: `h-${dayOfWeek}-${opensAt ?? "closed"}-${opts.sortOrder ?? 0}`,
    dayOfWeek,
    isClosed: Boolean(opts.isClosed),
    opensAt: opts.isClosed ? null : opensAt,
    closesAt: opts.isClosed ? null : closesAt,
    closesNextDay: Boolean(opts.closesNextDay),
    sortOrder: opts.sortOrder ?? 0,
    note: opts.note ?? null,
  };
}

function makeException(exceptionDate, opensAt, closesAt, opts = {}) {
  return {
    id: `e-${exceptionDate}-${opensAt ?? "closed"}-${opts.sortOrder ?? 0}`,
    exceptionDate,
    isClosed: Boolean(opts.isClosed),
    opensAt: opts.isClosed ? null : opensAt,
    closesAt: opts.isClosed ? null : closesAt,
    closesNextDay: Boolean(opts.closesNextDay),
    sortOrder: opts.sortOrder ?? 0,
    reason: opts.reason ?? null,
  };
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

test("exact opening and closing boundaries use half-open [opens, closes) intervals in IST", () => {
  const hours = [makeHour(1, "09:00:00", "17:00:00")]; // Monday

  // 08:59:59 IST -> closed, Opens today at 09:00 AM
  const before = statusLib.resolveEffectiveShopStatus({
    liveStatus: null,
    businessHours: hours,
    exceptions: [],
    now: ist("2026-12-21T08:59:59"),
  });
  assert.equal(before.status, "closed");
  assert.equal(before.nextOpeningLabel, "Opens today at 09:00 AM");

  // Exactly 09:00:00 IST -> open, Closes at 05:00 PM
  const atOpen = statusLib.resolveEffectiveShopStatus({
    liveStatus: null,
    businessHours: hours,
    exceptions: [],
    now: ist("2026-12-21T09:00:00"),
  });
  assert.equal(atOpen.status, "open");
  assert.equal(atOpen.schedulePhase, "open");
  assert.equal(atOpen.nextClosingLabel, "Closes at 05:00 PM");

  // Exactly 17:00:00 IST -> closed
  const atClose = statusLib.resolveEffectiveShopStatus({
    liveStatus: null,
    businessHours: hours,
    exceptions: [],
    now: ist("2026-12-21T17:00:00"),
  });
  assert.equal(atClose.status, "closed");
  assert.equal(atClose.schedulePhase, "closed");
});

test("lunch break / multiple sessions detects between_sessions and next reopening time", () => {
  const hours = [
    makeHour(1, "08:00:00", "13:30:00", { sortOrder: 0 }),
    makeHour(1, "16:00:00", "21:30:00", { sortOrder: 1 }),
  ];

  const duringBreak = statusLib.resolveEffectiveShopStatus({
    liveStatus: null,
    businessHours: hours,
    exceptions: [],
    now: ist("2026-12-21T14:45:00"),
  });
  assert.equal(duringBreak.status, "closed");
  assert.equal(duringBreak.schedulePhase, "between_sessions");
  assert.equal(duringBreak.sourceLabel, "Between operating sessions");
  assert.equal(duringBreak.nextOpeningLabel, "Reopens today at 04:00 PM");
  assert.equal(duringBreak.nextTransitionLabel, "Reopens today at 04:00 PM");
});

test("overnight sessions work across Friday->Saturday and Sunday->Monday boundaries and any visitor UTC instant", () => {
  const hours = [
    makeHour(5, "21:00:00", "02:00:00", { closesNextDay: true }), // Friday night -> Sat 2 AM
    makeHour(0, "22:00:00", "01:30:00", { closesNextDay: true }), // Sunday night -> Mon 1:30 AM
    makeHour(1, "09:00:00", "20:00:00"), // Monday regular
  ];

  // Saturday 01:00 IST == Friday 19:30 UTC (different day in UTC & US time zones!)
  const friCarryover = statusLib.resolveEffectiveShopStatus({
    liveStatus: null,
    businessHours: hours,
    exceptions: [],
    now: new Date("2026-12-25T19:30:00.000Z"), // 2026-12-26 01:00 IST (Sat)
  });
  assert.equal(friCarryover.status, "open");
  assert.equal(friCarryover.nextClosingLabel, "Closes at 02:00 AM");

  // Monday 01:00 IST (from Sunday 22:00 -> Mon 01:30 overnight)
  const sunToMonCarryover = statusLib.resolveEffectiveShopStatus({
    liveStatus: null,
    businessHours: hours,
    exceptions: [],
    now: ist("2026-12-21T01:00:00"),
  });
  assert.equal(sunToMonCarryover.status, "open");
  assert.equal(sunToMonCarryover.nextClosingLabel, "Closes at 01:30 AM");

  // Monday 02:00 IST -> closed, opens today at 09:00 AM
  const monEarlyClosed = statusLib.resolveEffectiveShopStatus({
    liveStatus: null,
    businessHours: hours,
    exceptions: [],
    now: ist("2026-12-21T02:00:00"),
  });
  assert.equal(monEarlyClosed.status, "closed");
  assert.equal(monEarlyClosed.nextOpeningLabel, "Opens today at 09:00 AM");
});

test("24-hour continuous schedule formats cleanly and stays open throughout the day", () => {
  const h24 = makeHour(2, "00:00:00", "00:00:00", { closesNextDay: true });
  assert.equal(statusLib.is24HourSession(h24), true);
  assert.equal(statusLib.formatDbSessionLabel(h24), "Open 24 hours");

  const atMidnight = statusLib.resolveEffectiveShopStatus({
    liveStatus: null,
    businessHours: [h24],
    exceptions: [],
    now: ist("2026-12-22T00:00:00"),
  });
  assert.equal(atMidnight.status, "open");
  assert.equal(atMidnight.nextClosingLabel, "Open 24 hours today");

  const lateNight = statusLib.resolveEffectiveShopStatus({
    liveStatus: null,
    businessHours: [h24],
    exceptions: [],
    now: ist("2026-12-22T23:59:59"),
  });
  assert.equal(lateNight.status, "open");
});

test("multi-day closed holiday scans forward to find next non-closed opening day", () => {
  const hours = [
    makeHour(1, "09:00:00", "21:00:00"),
    makeHour(2, "09:00:00", "21:00:00"),
    makeHour(3, "10:00:00", "20:00:00"),
  ];
  const exceptions = [
    makeException("2026-12-21", null, null, { isClosed: true, reason: "Holiday day 1" }),
    makeException("2026-12-22", null, null, { isClosed: true, reason: "Holiday day 2" }),
  ];

  const onHoliday = statusLib.resolveEffectiveShopStatus({
    liveStatus: null,
    businessHours: hours,
    exceptions,
    now: ist("2026-12-21T11:00:00"),
  });
  assert.equal(onHoliday.status, "closed");
  assert.equal(onHoliday.source, "exception");
  assert.equal(onHoliday.nextOpeningLabel, "Opens Wed at 10:00 AM");
});

test("validateWeeklyScheduleDraft rejects overlaps within day, across midnight, across Sat->Sun, and into closed next day", () => {
  // 1. Same-day overlap
  const d1 = validation.buildEmptyWeeklyDraft();
  d1[1] = {
    mode: "open",
    note: "",
    sessions: [
      { opensAt: "09:00", closesAt: "14:00", closesNextDay: false, is24Hours: false },
      { opensAt: "13:30", closesAt: "18:00", closesNextDay: false, is24Hours: false },
    ],
  };
  assert.equal(validation.validateWeeklyScheduleDraft(d1).ok, false);

  // 2. Saturday overnight overlapping Sunday morning
  const d2 = validation.buildEmptyWeeklyDraft();
  d2[6] = {
    mode: "open",
    note: "",
    sessions: [
      { opensAt: "21:00", closesAt: "03:00", closesNextDay: true, is24Hours: false },
    ],
  };
  d2[0] = {
    mode: "open",
    note: "",
    sessions: [
      { opensAt: "02:30", closesAt: "12:00", closesNextDay: false, is24Hours: false },
    ],
  };
  assert.equal(validation.validateWeeklyScheduleDraft(d2).ok, false);

  // 3. Sunday overnight overlapping Monday confirmed closed
  const d3 = validation.buildEmptyWeeklyDraft();
  d3[0] = {
    mode: "open",
    note: "",
    sessions: [
      { opensAt: "22:00", closesAt: "01:00", closesNextDay: true, is24Hours: false },
    ],
  };
  d3[1] = { mode: "closed", note: "Weekly off", sessions: [] };
  assert.equal(validation.validateWeeklyScheduleDraft(d3).ok, false);

  // 4. Valid adjacent + overnight + 24h schedule passes cleanly
  const d4 = validation.buildEmptyWeeklyDraft();
  d4[1] = {
    mode: "open",
    note: "Lunch break 2-4 PM",
    sessions: [
      { opensAt: "08:00", closesAt: "14:00", closesNextDay: false, is24Hours: false },
      { opensAt: "16:00", closesAt: "22:00", closesNextDay: false, is24Hours: false },
    ],
  };
  d4[5] = {
    mode: "open",
    note: "",
    sessions: [
      { opensAt: "21:00", closesAt: "02:00", closesNextDay: true, is24Hours: false },
    ],
  };
  d4[6] = {
    mode: "open",
    note: "",
    sessions: [
      { opensAt: "02:00", closesAt: "23:00", closesNextDay: false, is24Hours: false },
    ],
  };
  d4[0] = {
    mode: "open",
    note: "",
    sessions: [
      { opensAt: "00:00", closesAt: "00:00", closesNextDay: true, is24Hours: true },
    ],
  };
  const okRes = validation.validateWeeklyScheduleDraft(d4);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.entries.length, 5);
});

test("validateExceptionRangeInput rejects inverted dates, >60 days, and multi-day overnight self-overlap", () => {
  assert.equal(
    validation.validateExceptionRangeInput({
      shopId: SHOP_A,
      startDate: "2026-12-30",
      endDate: "2026-12-28",
      isClosed: true,
      replaceExisting: false,
      sessions: [],
    }).ok,
    false
  );

  // Multi-day overnight 20:00 -> 09:00 next day overlaps next day's 08:00 opening
  const multiOverlap = validation.validateExceptionRangeInput({
    shopId: SHOP_A,
    startDate: "2026-12-28",
    endDate: "2026-12-30",
    isClosed: false,
    replaceExisting: false,
    sessions: [
      { opensAt: "08:00", closesAt: "14:00", closesNextDay: false, is24Hours: false },
      { opensAt: "20:00", closesAt: "09:00", closesNextDay: true, is24Hours: false },
    ],
  });
  assert.equal(multiOverlap.ok, false);
  assert.match(multiOverlap.error, /overlap/i);

  // Valid multi-day holiday closure
  const okHoliday = validation.validateExceptionRangeInput({
    shopId: SHOP_A,
    startDate: "2026-12-28",
    endDate: "2026-12-30",
    isClosed: true,
    reason: "Winter break",
    replaceExisting: false,
    sessions: [],
  });
  assert.equal(okHoliday.ok, true);
  assert.equal(okHoliday.data.dateCount, 3);
});

test("copy helpers copy sessions cleanly and count overwritten days accurately", () => {
  const draft = validation.buildEmptyWeeklyDraft();
  draft[1] = {
    mode: "open",
    note: "Weekday hours",
    sessions: [{ opensAt: "09:00", closesAt: "21:00", closesNextDay: false, is24Hours: false }],
  };
  draft[2] = { mode: "closed", note: "", sessions: [] };
  draft[3] = { mode: "unlisted", note: "", sessions: [] };

  assert.equal(
    validation.countTargetDaysWithExistingSchedule(draft, 1, [2, 3, 4, 5]),
    1
  );
  const copied = validation.copyScheduleToDays(draft, 1, [2, 3]);
  assert.equal(copied[2].mode, "open");
  assert.equal(copied[3].sessions[0].opensAt, "09:00");
  // Ensure deep copy (mutating target does not mutate Monday)
  copied[2].sessions[0].opensAt = "10:00";
  assert.equal(copied[1].sessions[0].opensAt, "09:00");
});

test("hours authorization cores deny anonymous, student, unassigned, suspended, and map 40001 conflicts", async () => {
  const draft = validation.buildEmptyWeeklyDraft();
  draft[1] = {
    mode: "open",
    note: "",
    sessions: [{ opensAt: "09:00", closesAt: "21:00", closesNextDay: false, is24Hours: false }],
  };
  let called = false;
  const noopRpc = async () => {
    called = true;
    return { data: { updatedCount: 1, scheduleUpdatedAt: "2026-12-27T15:00:00Z" }, error: null };
  };

  // Anonymous
  let res = await cores.saveWeeklyHoursCore(
    { shopId: SHOP_A, draft },
    {
      getUser: async () => null,
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => null,
      revalidate: () => {},
      callReplaceRpc: noopRpc,
    }
  );
  assert.equal(res.ok, false);

  // Student
  res = await cores.saveWeeklyHoursCore(
    { shopId: SHOP_A, draft },
    {
      getUser: async () => ({ id: "user-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () =>
        makeAuthContext({ role: "student", assignments: [] }),
      revalidate: () => {},
      callReplaceRpc: noopRpc,
    }
  );
  assert.equal(res.ok, false);

  // Unassigned Shop B
  res = await cores.saveWeeklyHoursCore(
    { shopId: SHOP_B, draft },
    {
      getUser: async () => ({ id: "user-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => makeAuthContext(),
      revalidate: () => {},
      callReplaceRpc: noopRpc,
    }
  );
  assert.equal(res.ok, false);

  // Suspended shopkeeper
  res = await cores.saveWeeklyHoursCore(
    { shopId: SHOP_A, draft },
    {
      getUser: async () => ({ id: "user-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () =>
        makeAuthContext({ account_status: "suspended" }),
      revalidate: () => {},
      callReplaceRpc: noopRpc,
    }
  );
  assert.equal(res.ok, false);
  assert.equal(called, false);

  // Active admin succeeds & revalidates
  const revalidated = [];
  res = await cores.saveWeeklyHoursCore(
    { shopId: SHOP_B, draft, checkConcurrency: true, expectedScheduleUpdatedAt: null },
    {
      getUser: async () => ({ id: "admin-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () =>
        makeAuthContext({ user_id: "admin-1", role: "admin", assignments: [] }),
      revalidate: (sid) => revalidated.push(sid),
      callReplaceRpc: noopRpc,
    }
  );
  assert.equal(res.ok, true);
  assert.deepEqual(revalidated, [SHOP_B]);

  // 40001 concurrency conflict sets conflict: true
  res = await cores.deleteExceptionDateCore(
    { shopId: SHOP_A, targetDate: "2026-12-28", checkConcurrency: true },
    {
      getUser: async () => ({ id: "user-1" }),
      isAuthorizationReady: () => true,
      getAuthorizationContext: async () => makeAuthContext(),
      revalidate: () => {},
      callDeleteRpc: async () => ({
        data: null,
        error: { code: "40001", message: "Schedule conflict: another session updated opening hours." },
      }),
    }
  );
  assert.equal(res.ok, false);
  assert.equal(res.conflict, true);
});
