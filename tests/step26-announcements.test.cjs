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

const val = loadTsModule(
  "src/features/announcements/lib/announcements-validation.ts"
);
const cores = loadTsModule(
  "src/features/announcements/lib/announcements-cores.ts"
);

const SHOP_A = "11111111-1111-4111-8111-111111111111";
const SHOP_B = "22222222-2222-4222-8222-222222222222";
const ANN_1 = "33333333-3333-4333-8333-333333333333";
const ITEM_1 = "44444444-4444-4444-8444-444444444444";

describe("Step 26: Announcement lifecycle & promotional pricing", () => {
  it("derives active, scheduled, expired, draft and archived phases deterministically", () => {
    const now = new Date("2026-12-28T10:00:00.000Z");

    assert.equal(
      val.deriveAnnouncementLifecyclePhase(
        {
          publicationStatus: "draft",
          startsAt: "2026-12-28T08:00:00.000Z",
          expiresAt: "2026-12-29T08:00:00.000Z",
        },
        now
      ),
      "draft"
    );
    assert.equal(
      val.deriveAnnouncementLifecyclePhase(
        {
          publicationStatus: "archived",
          startsAt: "2026-12-28T08:00:00.000Z",
          expiresAt: null,
        },
        now
      ),
      "archived"
    );
    assert.equal(
      val.deriveAnnouncementLifecyclePhase(
        {
          publicationStatus: "published",
          startsAt: "2026-12-28T12:00:00.000Z",
          expiresAt: "2026-12-29T12:00:00.000Z",
        },
        now
      ),
      "scheduled"
    );
    assert.equal(
      val.deriveAnnouncementLifecyclePhase(
        {
          publicationStatus: "published",
          startsAt: "2026-12-28T08:00:00.000Z",
          expiresAt: "2026-12-28T10:00:00.000Z",
        },
        now
      ),
      "expired"
    );
    assert.equal(
      val.deriveAnnouncementLifecyclePhase(
        {
          publicationStatus: "published",
          startsAt: "2026-12-28T09:00:00.000Z",
          expiresAt: "2026-12-28T18:00:00.000Z",
        },
        now
      ),
      "active"
    );
  });

  it("computes exact paise-based promotional prices without floating-point drift", () => {
    const pct = val.computePromotionalItemPrice({
      baseRegularPrice: 199.99,
      discountType: "percentage",
      discountValue: 15,
    });
    assert.equal(pct.ok, true);
    assert.equal(pct.regularPrice, 199.99);
    assert.equal(pct.promoPrice, 169.99);
    assert.equal(pct.savingsAmount, 30);
    assert.equal(pct.savingsPercent, 15);

    const fixed = val.computePromotionalItemPrice({
      baseRegularPrice: 120,
      discountType: "fixed_amount",
      discountValue: 25,
    });
    assert.equal(fixed.ok, true);
    assert.equal(fixed.promoPrice, 95);
    assert.equal(fixed.savingsAmount, 25);

    const special = val.computePromotionalItemPrice({
      baseRegularPrice: 80,
      discountType: "special_price",
      discountValue: 60,
      itemPromoPrice: 55,
    });
    assert.equal(special.ok, true);
    assert.equal(special.promoPrice, 55);
    assert.equal(special.savingsAmount, 25);

    // Rejects invalid / excessive / missing prices
    assert.equal(
      val.computePromotionalItemPrice({
        baseRegularPrice: 50,
        discountType: "fixed_amount",
        discountValue: 60,
      }).ok,
      false
    );
    assert.equal(
      val.computePromotionalItemPrice({
        baseRegularPrice: 50,
        discountType: "special_price",
        discountValue: 50,
      }).ok,
      false
    );
    assert.equal(
      val.computePromotionalItemPrice({
        baseRegularPrice: null,
        discountType: "percentage",
        discountValue: 10,
      }).ok,
      false
    );
  });

  it("applies deterministic precedence between Step 22 catalogue discounts and Step 26 offers", () => {
    const now = new Date("2026-12-28T10:00:00.000Z");

    // 1. Active offer lower than existing Step 22 price wins
    const activeBetter = val.resolveEffectivePromotionalPrice(
      { price: 90, originalPrice: 100 },
      [
        {
          announcementId: ANN_1,
          title: "Evening Deal",
          category: "discount_offer",
          promoBadge: "25% OFF",
          discountType: "percentage",
          discountValue: 25,
          itemPromoPrice: null,
          publicationStatus: "published",
          startsAt: "2026-12-28T08:00:00.000Z",
          expiresAt: "2026-12-28T18:00:00.000Z",
        },
      ],
      now
    );
    assert.equal(activeBetter.effectivePrice, 75);
    assert.equal(activeBetter.effectiveOriginalPrice, 100);
    assert.equal(activeBetter.hasActivePromotion, true);
    assert.equal(activeBetter.activeOffer.savingsAmount, 25);

    // 2. Existing Step 22 discount already lower than offer -> NEVER raises price
    const catalogAlreadyLower = val.resolveEffectivePromotionalPrice(
      { price: 70, originalPrice: 100 },
      [
        {
          announcementId: ANN_1,
          title: "10% Off",
          category: "discount_offer",
          promoBadge: null,
          discountType: "percentage",
          discountValue: 10,
          itemPromoPrice: null,
          publicationStatus: "published",
          startsAt: "2026-12-28T08:00:00.000Z",
          expiresAt: "2026-12-28T18:00:00.000Z",
        },
      ],
      now
    );
    assert.equal(catalogAlreadyLower.effectivePrice, 70);
    assert.equal(catalogAlreadyLower.effectiveOriginalPrice, 100);
    assert.equal(catalogAlreadyLower.hasActivePromotion, false);

    // 3. Expired and future offers NEVER alter current price
    const expiredAndFuture = val.resolveEffectivePromotionalPrice(
      { price: 100, originalPrice: null },
      [
        {
          announcementId: ANN_1,
          title: "Yesterday Offer",
          category: "discount_offer",
          promoBadge: null,
          discountType: "percentage",
          discountValue: 30,
          itemPromoPrice: null,
          publicationStatus: "published",
          startsAt: "2026-12-27T08:00:00.000Z",
          expiresAt: "2026-12-27T18:00:00.000Z",
        },
        {
          announcementId: ANN_1,
          title: "Tomorrow Offer",
          category: "festival_offer",
          promoBadge: null,
          discountType: "fixed_amount",
          discountValue: 20,
          itemPromoPrice: null,
          publicationStatus: "published",
          startsAt: "2026-12-29T08:00:00.000Z",
          expiresAt: "2026-12-30T18:00:00.000Z",
        },
      ],
      now
    );
    assert.equal(expiredAndFuture.effectivePrice, 100);
    assert.equal(expiredAndFuture.effectiveOriginalPrice, null);
    assert.equal(expiredAndFuture.hasActivePromotion, false);

    // 4. Non-discount daily special attaches badge without changing price
    const specialOnly = val.resolveEffectivePromotionalPrice(
      { price: 65, originalPrice: null },
      [
        {
          announcementId: ANN_1,
          title: "Chef Special Paneer Roll",
          category: "daily_special",
          promoBadge: "Today's Special",
          discountType: null,
          discountValue: null,
          itemPromoPrice: null,
          publicationStatus: "published",
          startsAt: "2026-12-28T08:00:00.000Z",
          expiresAt: "2026-12-28T20:00:00.000Z",
        },
      ],
      now
    );
    assert.equal(specialOnly.effectivePrice, 65);
    assert.equal(specialOnly.hasActivePromotion, true);
    assert.equal(specialOnly.activeOffer.badgeLabel, "Today's Special");
  });

  it("validates all 9 announcement categories, dates, discounts and error mapping", () => {
    assert.equal(val.ALL_ANNOUNCEMENT_CATEGORIES.length, 9);

    const validNotice = val.validateSaveAnnouncementInput({
      shopId: SHOP_A,
      title: "  Updated Exam Timings  ",
      content: "Open until midnight during end-semester exams.",
      category: "opening_hours_update",
      publicationStatus: "published",
      startsAtIso: "2026-12-28T10:00:00.000Z",
      expiresAtIso: "2026-12-30T10:00:00.000Z",
    });
    assert.equal(validNotice.ok, true);
    assert.equal(validNotice.data.announcementType, "notice");
    assert.equal(validNotice.data.title, "Updated Exam Timings");

    // Expiry <= start rejected
    const badWindow = val.validateSaveAnnouncementInput({
      shopId: SHOP_A,
      title: "Bad window",
      content: "Ends before start.",
      category: "discount_offer",
      startsAtIso: "2026-12-29T10:00:00.000Z",
      expiresAtIso: "2026-12-28T10:00:00.000Z",
      discountType: "percentage",
      discountValue: 10,
    });
    assert.equal(badWindow.ok, false);

    // Moderation requires non-empty private reason
    const missingModNote = val.validateTransitionAnnouncementInput({
      shopId: SHOP_A,
      announcementId: ANN_1,
      action: "moderate_unpublish",
      moderationNote: "   ",
    });
    assert.equal(missingModNote.ok, false);

    assert.match(
      val.mapAnnouncementError({ code: "23P01" }),
      /overlapping promotional offer/i
    );
    assert.match(
      val.mapAnnouncementError({ code: "40001" }),
      /another session updated/i
    );
  });

  it("enforces shopkeeper assignment, admin moderation and revalidation in server cores", async () => {
    let rpcCalls = 0;
    const revalidated = [];

    const makeDeps = (context) => ({
      isAuthReady: true,
      userId: context?.user_id ?? null,
      context,
      client: {
        rpc: async (fn, args) => {
          rpcCalls += 1;
          return { data: { announcement_id: ANN_1, fn, args }, error: null };
        },
        getShopSlug: async () => "campus-cafe",
      },
      revalidate: (sid, slug) => revalidated.push({ sid, slug }),
    });

    // Student denied
    const studentRes = await cores.saveShopAnnouncementCore(
      {
        shopId: SHOP_A,
        title: "Hack",
        content: "Unauthorized post",
        category: "general",
      },
      makeDeps({
        user_id: "u-student",
        role: "student",
        account_status: "active",
        assignments: [],
      })
    );
    assert.equal(studentRes.ok, false);
    assert.equal(rpcCalls, 0);

    // Shopkeeper assigned to SHOP_B denied on SHOP_A
    const crossShopRes = await cores.saveShopAnnouncementCore(
      {
        shopId: SHOP_A,
        title: "Cross-shop",
        content: "Not my shop",
        category: "general",
      },
      makeDeps({
        user_id: "u-keeper",
        role: "shopkeeper",
        account_status: "active",
        assignments: [
          {
            shop_id: SHOP_B,
            assignment_role: "manager",
            publication_status: "published",
          },
        ],
      })
    );
    assert.equal(crossShopRes.ok, false);
    assert.equal(rpcCalls, 0);

    // Suspended keeper denied
    const suspendedRes = await cores.saveShopAnnouncementCore(
      {
        shopId: SHOP_A,
        title: "Suspended",
        content: "Blocked",
        category: "general",
      },
      makeDeps({
        user_id: "u-keeper",
        role: "shopkeeper",
        account_status: "suspended",
        assignments: [
          {
            shop_id: SHOP_A,
            assignment_role: "manager",
            publication_status: "published",
          },
        ],
      })
    );
    assert.equal(suspendedRes.ok, false);
    assert.equal(rpcCalls, 0);

    // Assigned shopkeeper denied for admin-only moderation action
    const keeperModRes = await cores.transitionShopAnnouncementCore(
      {
        shopId: SHOP_A,
        announcementId: ANN_1,
        action: "moderate_unpublish",
        moderationNote: "Trying to moderate",
      },
      makeDeps({
        user_id: "u-keeper",
        role: "shopkeeper",
        account_status: "active",
        assignments: [
          {
            shop_id: SHOP_A,
            assignment_role: "manager",
            publication_status: "published",
          },
        ],
      })
    );
    assert.equal(keeperModRes.ok, false);
    assert.equal(rpcCalls, 0);

    // Assigned shopkeeper succeeds on save + revalidates
    const keeperSave = await cores.saveShopAnnouncementCore(
      {
        shopId: SHOP_A,
        title: "Combo Offer",
        content: "Save 15% on cold coffee.",
        category: "discount_offer",
        publicationStatus: "published",
        discountType: "percentage",
        discountValue: 15,
        linkedItems: [{ itemId: ITEM_1, promoPrice: null }],
      },
      makeDeps({
        user_id: "u-keeper",
        role: "shopkeeper",
        account_status: "active",
        assignments: [
          {
            shop_id: SHOP_A,
            assignment_role: "manager",
            publication_status: "published",
          },
        ],
      })
    );
    assert.equal(keeperSave.ok, true);
    assert.equal(rpcCalls, 1);
    assert.equal(revalidated.length, 1);
    assert.equal(revalidated[0].slug, "campus-cafe");

    // Admin succeeds on moderate_unpublish with private note
    const adminMod = await cores.transitionShopAnnouncementCore(
      {
        shopId: SHOP_A,
        announcementId: ANN_1,
        action: "moderate_unpublish",
        moderationNote: "Misleading pricing claim verified with shop.",
      },
      makeDeps({
        user_id: "u-admin",
        role: "admin",
        account_status: "active",
        assignments: [],
      })
    );
    assert.equal(adminMod.ok, true);
    assert.equal(rpcCalls, 2);
  });
});
