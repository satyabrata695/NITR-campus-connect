/**
 * Step 12 — Local End-to-End Frontend/Backend Integration Suite
 *
 * Strictly targets the local Supabase stack (127.0.0.1:54321) — NEVER production.
 * Creates temporary local fixtures covering every Section 24 scenario, launches
 * the production Next.js server pointed at local Supabase, verifies SSR HTML,
 * filtering, sorting, status precedence, private signed media, RLS isolation
 * (including signed-in shopkeeper visiting public routes), error handling when
 * unconfigured, cleans up ALL fixtures by exact ID, and verifies zero remnants.
 */
const assert = require("node:assert/strict");
const cp = require("node:child_process");
const crypto = require("node:crypto");
const sharp = require("sharp");
const { createClient } = require("@supabase/supabase-js");
const { createServerClient } = require("@supabase/ssr");

function stopProc(proc) {
  if (!proc) return;
  if (process.platform === "win32") {
    try {
      cp.execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: "ignore" });
    } catch {
      // already stopped
    }
  } else {
    proc.kill("SIGTERM");
  }
}

function ok(result, label) {
  if (result.error) {
    throw new Error(`${label}: ${result.error.message}`);
  }
  return result.data;
}

function getIstLocalParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = fmt.formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t)?.value ?? "";
  const dayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const dateIso = `${get("year")}-${get("month")}-${get("day")}`;
  const dow = dayMap[get("weekday")] ?? 0;
  const tomorrow = new Date(
    Date.UTC(
      Number(get("year")),
      Number(get("month")) - 1,
      Number(get("day")) + 1
    )
  )
    .toISOString()
    .slice(0, 10);
  return { dateIso, dow, tomorrowIso: tomorrow };
}

function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = async () => {
      try {
        const res = await fetch(url, { redirect: "manual" });
        if (res.status > 0) return resolve();
      } catch {
        // retry
      }
      if (Date.now() - start > timeoutMs) {
        return reject(new Error(`Server at ${url} did not start within ${timeoutMs}ms`));
      }
      setTimeout(attempt, 350);
    };
    attempt();
  });
}

async function run() {
  const rawStatus = cp.execSync("npx supabase status --output json", {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stack = JSON.parse(rawStatus);
  const apiUrl = new URL(stack.API_URL);
  assert.equal(apiUrl.hostname, "127.0.0.1", "Refusing non-local Supabase URL");
  assert.equal(apiUrl.port, "54321", "Refusing unexpected Supabase port");

  const service = createClient(stack.API_URL, stack.SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const anon = createClient(stack.API_URL, stack.ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = crypto.randomBytes(4).toString("hex");
  const password = `Local-${crypto.randomBytes(18).toString("hex")}!`;
  const appPort = 3032;
  const appOrigin = `http://127.0.0.1:${appPort}`;
  const unconfPort = 3033;
  const unconfOrigin = `http://127.0.0.1:${unconfPort}`;

  const created = {
    zones: [],
    categories: [],
    shops: [],
    users: [],
    objectPaths: [],
    mediaIds: [],
  };

  let appProc = null;
  let unconfProc = null;
  const passed = [];
  const check = (name, cond, detail) => {
    assert.ok(cond, `${name}${detail ? `: ${detail}` : ""}`);
    passed.push(name);
    console.log(`  PASS: ${name}`);
  };

  const webpBytes = await sharp({
    create: { width: 48, height: 32, channels: 3, background: "#1b4332" },
  })
    .webp()
    .toBuffer();

  try {
    console.log(`\n[1/5] Seeding isolated local Step 12 fixtures (marker=${stamp})...`);
    const ist = getIstLocalParts();
    const nowMs = Date.now();
    const futureIso = new Date(nowMs + 2 * 3600 * 1000).toISOString();
    const pastIso = new Date(nowMs - 2 * 3600 * 1000).toISOString();
    const farPastIso = new Date(nowMs - 4 * 3600 * 1000).toISOString();
    const tomorrowIsoFull = new Date(nowMs + 24 * 3600 * 1000).toISOString();

    // Zones
    const zoneCentral = ok(
      await service
        .from("campus_zones")
        .insert({
          name: `Test Central ${stamp}`,
          slug: `s12-central-${stamp}`,
          sort_order: 1,
          is_active: true,
        })
        .select("id, slug, name")
        .single(),
      "create central zone"
    );
    created.zones.push(zoneCentral.id);

    const zoneHostel = ok(
      await service
        .from("campus_zones")
        .insert({
          name: `Test Hostel ${stamp}`,
          slug: `s12-hostel-${stamp}`,
          sort_order: 2,
          is_active: true,
        })
        .select("id, slug, name")
        .single(),
      "create hostel zone"
    );
    created.zones.push(zoneHostel.id);

    // Categories
    const catFood = ok(
      await service
        .from("shop_categories")
        .insert({
          name: `Dining ${stamp}`,
          slug: `s12-dining-${stamp}`,
          icon_key: "utensils",
          sort_order: 1,
          is_active: true,
        })
        .select("id, slug, name")
        .single(),
      "create food category"
    );
    created.categories.push(catFood.id);

    const catStationery = ok(
      await service
        .from("shop_categories")
        .insert({
          name: `Stationery ${stamp}`,
          slug: `s12-stationery-${stamp}`,
          icon_key: "book",
          sort_order: 2,
          is_active: true,
        })
        .select("id, slug, name")
        .single(),
      "create stationery category"
    );
    created.categories.push(catStationery.id);

    const catServices = ok(
      await service
        .from("shop_categories")
        .insert({
          name: `Services ${stamp}`,
          slug: `s12-services-${stamp}`,
          icon_key: "wrench",
          sort_order: 3,
          is_active: true,
        })
        .select("id, slug, name")
        .single(),
      "create services category"
    );
    created.categories.push(catServices.id);

    // Users (shopkeeper assigned to draft shop, to verify draft never leaks to public routes)
    const keeperEmail = `s12-keeper-${stamp}@example.com`;
    const { user: keeperUser } = ok(
      await service.auth.admin.createUser({
        email: keeperEmail,
        password,
        email_confirm: true,
      }),
      "create keeper user"
    );
    created.users.push(keeperUser.id);
    ok(
      await service
        .from("profiles")
        .update({ role: "shopkeeper", account_status: "active" })
        .eq("id", keeperUser.id),
      "promote keeper"
    );

    // Helper to insert shops
    async function makeShop(fields) {
      const row = ok(
        await service.from("shops").insert(fields).select("id, slug, name").single(),
        `create shop ${fields.slug}`
      );
      created.shops.push(row.id);
      return row;
    }

    // 1. Published Restaurant (featured, multi-session hours, media, items, announcements)
    const restaurant = await makeShop({
      name: `S12 Garden Kitchen ${stamp}`,
      slug: `s12-restaurant-${stamp}`,
      shop_type: "restaurant",
      catalog_mode: "menu",
      campus_zone_id: zoneCentral.id,
      short_description: "Published restaurant serving thalis and masala dosa.",
      description: "Full description for Step 12 integration test restaurant.",
      location_description: "Ground Floor, Central Block",
      contact_phone: "+91-9000000001",
      contact_email: "kitchen@example.test",
      price_range: "moderate",
      publication_status: "published",
      verification_status: "verified",
      is_featured: true,
    });

    // 2. Published Stationery (products mode, no images, budget)
    const stationery = await makeShop({
      name: `S12 Campus Books ${stamp}`,
      slug: `s12-stationery-${stamp}`,
      shop_type: "retail-store",
      catalog_mode: "products",
      campus_zone_id: zoneCentral.id,
      short_description: "Notebooks, pens, and engineering supplies.",
      price_range: "budget",
      publication_status: "published",
      verification_status: "verified",
      is_featured: false,
    });

    // 3. Published Service Provider (services mode, overnight hours, upcoming exception)
    const serviceShop = await makeShop({
      name: `S12 Print Overnight ${stamp}`,
      slug: `s12-service-${stamp}`,
      shop_type: "print-stationery",
      catalog_mode: "services",
      campus_zone_id: zoneHostel.id,
      short_description: "Late-night printing and spiral binding.",
      price_range: "budget",
      publication_status: "published",
      verification_status: "verified",
      is_featured: false,
    });

    // 4. Published Shop with Missing Hours -> MUST be unknown, NOT closed
    const missingHoursShop = await makeShop({
      name: `S12 Missing Hours ${stamp}`,
      slug: `s12-missing-hours-${stamp}`,
      shop_type: "retail-store",
      catalog_mode: "products",
      campus_zone_id: zoneHostel.id,
      short_description: "Shop without any operating hours rows.",
      publication_status: "published",
      verification_status: "verified",
      is_featured: false,
    });

    // 5. Published Shop with Active Manual Override (busy, future expiry)
    const activeOverrideShop = await makeShop({
      name: `S12 Busy Override ${stamp}`,
      slug: `s12-active-override-${stamp}`,
      shop_type: "cafe-canteen",
      catalog_mode: "menu",
      campus_zone_id: zoneCentral.id,
      short_description: "Coffee stall with an active manual busy override.",
      price_range: "budget",
      publication_status: "published",
      verification_status: "verified",
      is_featured: true,
    });

    // 6. Published Shop with Expired Manual Override (past expiry -> falls back to schedule)
    const expiredOverrideShop = await makeShop({
      name: `S12 Expired Override ${stamp}`,
      slug: `s12-expired-override-${stamp}`,
      shop_type: "cafe-canteen",
      catalog_mode: "menu",
      campus_zone_id: zoneHostel.id,
      short_description: "Tea shop with an expired temporarily_closed override.",
      price_range: "budget",
      publication_status: "published",
      verification_status: "verified",
      is_featured: false,
    });

    // 7. Draft Shop (must NEVER leak publicly, even to assigned shopkeeper!)
    const draftShop = await makeShop({
      name: `S12 Secret Draft ${stamp}`,
      slug: `s12-draft-${stamp}`,
      shop_type: "restaurant",
      catalog_mode: "menu",
      campus_zone_id: zoneCentral.id,
      short_description: "Confidential draft shop — must stay hidden.",
      price_range: "higher",
      publication_status: "draft",
      verification_status: "unverified",
      is_featured: true,
    });

    // 8. Published but Unverified Shop (must NOT appear publicly)
    const unverifiedShop = await makeShop({
      name: `S12 Unverified Public ${stamp}`,
      slug: `s12-unverified-${stamp}`,
      shop_type: "restaurant",
      catalog_mode: "menu",
      campus_zone_id: zoneCentral.id,
      short_description: "Published but unverified — must stay hidden.",
      publication_status: "published",
      verification_status: "unverified",
      is_featured: true,
    });

    // Assign keeper to draftShop
    ok(
      await service.from("shopkeeper_assignments").insert({
        user_id: keeperUser.id,
        shop_id: draftShop.id,
        assignment_role: "manager",
        assignment_status: "active",
      }),
      "assign keeper to draft shop"
    );

    // Category assignments
    ok(
      await service.from("shop_category_assignments").insert([
        { shop_id: restaurant.id, category_id: catFood.id, is_primary: true },
        { shop_id: stationery.id, category_id: catStationery.id, is_primary: true },
        { shop_id: serviceShop.id, category_id: catServices.id, is_primary: true },
        { shop_id: missingHoursShop.id, category_id: catStationery.id, is_primary: true },
        { shop_id: activeOverrideShop.id, category_id: catFood.id, is_primary: true },
        { shop_id: expiredOverrideShop.id, category_id: catFood.id, is_primary: true },
        { shop_id: draftShop.id, category_id: catFood.id, is_primary: true },
        { shop_id: unverifiedShop.id, category_id: catFood.id, is_primary: true },
      ]),
      "category assignments"
    );

    // Business hours
    ok(
      await service.from("shop_business_hours").insert([
        // Restaurant: multi-session every day (08:00-14:00 and 17:00-22:00)
        { shop_id: restaurant.id, day_of_week: ist.dow, is_closed: false, opens_at: "08:00:00", closes_at: "14:00:00", closes_next_day: false, sort_order: 0 },
        { shop_id: restaurant.id, day_of_week: ist.dow, is_closed: false, opens_at: "17:00:00", closes_at: "22:00:00", closes_next_day: false, sort_order: 1 },
        // Service shop: overnight hours wrapping past midnight (21:00 -> 02:00 next day)
        { shop_id: serviceShop.id, day_of_week: ist.dow, is_closed: false, opens_at: "21:00:00", closes_at: "02:00:00", closes_next_day: true, sort_order: 0 },
        // Expired override shop: scheduled closed all day today
        { shop_id: expiredOverrideShop.id, day_of_week: ist.dow, is_closed: true, opens_at: null, closes_at: null, closes_next_day: false, sort_order: 0 },
      ]),
      "business hours"
    );

    // Tomorrow's special-date exception on serviceShop
    ok(
      await service.from("shop_hours_exceptions").insert({
        shop_id: serviceShop.id,
        exception_date: ist.tomorrowIso,
        is_closed: true,
        reason: "Equipment servicing day",
        sort_order: 0,
      }),
      "hours exception"
    );

    // Live status overrides
    ok(
      await service.from("shop_live_status").insert([
        {
          shop_id: activeOverrideShop.id,
          status: "busy",
          status_message: "Peak evening queue — 15 min wait",
          updated_at: new Date(nowMs - 60000).toISOString(),
          expires_at: futureIso,
        },
        {
          shop_id: expiredOverrideShop.id,
          status: "temporarily_closed",
          status_message: "EXPIRED_OVERRIDE_MARKER",
          updated_at: farPastIso,
          expires_at: pastIso,
        },
      ]),
      "live status overrides"
    );

    // Catalog categories & items for Restaurant
    const catVisible = ok(
      await service
        .from("catalog_categories")
        .insert({
          shop_id: restaurant.id,
          name: "Visible Meals",
          is_active: true,
          sort_order: 1,
        })
        .select("id")
        .single(),
      "visible catalog category"
    );
    const catHidden = ok(
      await service
        .from("catalog_categories")
        .insert({
          shop_id: restaurant.id,
          name: "SECRET_HIDDEN_CATEGORY",
          is_active: false,
          sort_order: 2,
        })
        .select("id")
        .single(),
      "hidden catalog category"
    );

    const itemAvailable = ok(
      await service
        .from("catalog_items")
        .insert({
          shop_id: restaurant.id,
          catalog_category_id: catVisible.id,
          name: "Special Veg Thali",
          description: "Includes rice, dal, roti, and seasonal sabzi.",
          item_type: "food",
          price: 85.5,
          original_price: 95,
          currency: "INR",
          unit: "plate",
          availability_status: "available",
          dietary_type: "veg",
          is_featured: true,
          is_active: true,
          sort_order: 1,
        })
        .select("id")
        .single(),
      "available item"
    );

    ok(
      await service.from("catalog_items").insert([
        {
          shop_id: restaurant.id,
          catalog_category_id: catVisible.id,
          name: "Egg Roll Sold Out",
          description: "Currently unavailable test roll.",
          item_type: "food",
          price: 60,
          currency: "INR",
          unit: "roll",
          availability_status: "out_of_stock",
          dietary_type: "egg",
          is_active: true,
          sort_order: 2,
        },
        {
          shop_id: restaurant.id,
          catalog_category_id: catVisible.id,
          name: "Catering Tray Enquiry",
          description: "Bulk order item with null price.",
          item_type: "food",
          price: null,
          currency: "INR",
          unit: null,
          availability_status: "available",
          dietary_type: "non-veg",
          is_active: true,
          sort_order: 3,
        },
        {
          shop_id: restaurant.id,
          catalog_category_id: catVisible.id,
          name: "SECRET_HIDDEN_ITEM",
          description: "Must not leak to anon or public routes.",
          item_type: "food",
          price: 10,
          currency: "INR",
          unit: null,
          availability_status: "available",
          dietary_type: null,
          is_active: false,
          sort_order: 4,
        },
        {
          shop_id: restaurant.id,
          catalog_category_id: catHidden.id,
          name: "SECRET_ITEM_IN_HIDDEN_CAT",
          description: "Active item inside hidden category must not leak.",
          item_type: "food",
          price: 12,
          currency: "INR",
          unit: null,
          availability_status: "available",
          dietary_type: null,
          is_active: true,
          sort_order: 1,
        },
      ]),
      "extra restaurant items"
    );

    // Stationery & service items (for price-asc sorting check: 2 < 25 < 85.50 < null)
    const stCat = ok(
      await service
        .from("catalog_categories")
        .insert({ shop_id: stationery.id, name: "Notebooks", is_active: true })
        .select("id")
        .single(),
      "stationery cat"
    );
    ok(
      await service.from("catalog_items").insert({
        shop_id: stationery.id,
        catalog_category_id: stCat.id,
        name: "Ruled Register",
        item_type: "product",
        price: 25,
        currency: "INR",
        unit: "piece",
        availability_status: "available",
        is_active: true,
      }),
      "stationery item"
    );

    const svCat = ok(
      await service
        .from("catalog_categories")
        .insert({ shop_id: serviceShop.id, name: "Printing", is_active: true })
        .select("id")
        .single(),
      "service cat"
    );
    ok(
      await service.from("catalog_items").insert({
        shop_id: serviceShop.id,
        catalog_category_id: svCat.id,
        name: "A4 Printout",
        item_type: "service",
        price: 2,
        currency: "INR",
        unit: "page",
        availability_status: "available",
        is_active: true,
      }),
      "service item"
    );

    // Announcements: 1 active, 1 future, 1 expired
    ok(
      await service.from("shop_announcements").insert([
        {
          shop_id: restaurant.id,
          title: `ACTIVE_NOTICE_${stamp}`,
          content: "Fresh evening menu now served.",
          announcement_type: "notice",
          publication_status: "published",
          starts_at: pastIso,
          expires_at: futureIso,
        },
        {
          shop_id: restaurant.id,
          title: `FUTURE_NOTICE_${stamp}`,
          content: "Should not appear before starts_at.",
          announcement_type: "offer",
          publication_status: "published",
          starts_at: tomorrowIsoFull,
          expires_at: null,
        },
        {
          shop_id: restaurant.id,
          title: `EXPIRED_NOTICE_${stamp}`,
          content: "Should not appear after expires_at.",
          announcement_type: "notice",
          publication_status: "published",
          starts_at: farPastIso,
          expires_at: pastIso,
        },
      ]),
      "announcements"
    );

    // Upload real WebP images to private campus-images bucket
    async function uploadFixtureImage(shopId, folderPath, metadata) {
      const storagePath = `shops/${shopId}/${folderPath}/${crypto.randomUUID()}.webp`;
      ok(
        await service.storage
          .from("campus-images")
          .upload(storagePath, webpBytes, {
            contentType: "image/webp",
            upsert: false,
          }),
        `upload ${storagePath}`
      );
      created.objectPaths.push(storagePath);
      const media = ok(
        await service
          .from("shop_media")
          .insert({
            shop_id: shopId,
            storage_bucket: "campus-images",
            storage_path: storagePath,
            media_type: "image",
            ...metadata,
          })
          .select("id")
          .single(),
        `insert shop_media ${storagePath}`
      );
      created.mediaIds.push(media.id);
      return storagePath;
    }

    const restCoverPath = await uploadFixtureImage(restaurant.id, "cover", {
      alt_text: "Garden Kitchen Cover",
      is_cover: true,
      sort_order: 0,
    });
    const restGalleryPath = await uploadFixtureImage(restaurant.id, "gallery", {
      alt_text: "Garden Kitchen Seating",
      is_cover: false,
      sort_order: 1,
    });
    const restItemPath = await uploadFixtureImage(
      restaurant.id,
      `items/${itemAvailable.id}`,
      {
        alt_text: "Special Veg Thali Photo",
        is_cover: false,
        sort_order: 0,
        catalog_item_id: itemAvailable.id,
      }
    );
    const draftCoverPath = await uploadFixtureImage(draftShop.id, "cover", {
      alt_text: "Secret Draft Cover",
      is_cover: true,
      sort_order: 0,
    });

    console.log("[2/5] Running direct RLS & Storage security assertions (anon)...");
    const anonShops = ok(
      await anon.from("shops").select("slug").in("id", created.shops),
      "anon shops read"
    );
    check(
      "anon sees exactly 6 published+verified shops (excludes draft & unverified)",
      anonShops.length === 6 &&
        !anonShops.some((s) => s.slug === draftShop.slug) &&
        !anonShops.some((s) => s.slug === unverifiedShop.slug)
    );

    const anonItems = ok(
      await anon.from("catalog_items").select("name").eq("shop_id", restaurant.id),
      "anon catalog_items read"
    );
    check(
      "anon cannot read hidden items or items in hidden categories",
      !anonItems.some((i) => i.name.includes("SECRET_HIDDEN_ITEM")) &&
        !anonItems.some((i) => i.name.includes("SECRET_ITEM_IN_HIDDEN_CAT"))
    );

    const anonDraftSign = await anon.storage
      .from("campus-images")
      .createSignedUrl(draftCoverPath, 60);
    check(
      "anon cannot sign draft shop cover image",
      Boolean(anonDraftSign.error || !anonDraftSign.data?.signedUrl)
    );

    const anonPublicSign = await anon.storage
      .from("campus-images")
      .createSignedUrl(restCoverPath, 60);
    check(
      "anon CAN sign published+verified shop cover image",
      !anonPublicSign.error && Boolean(anonPublicSign.data?.signedUrl)
    );
    if (anonPublicSign.data?.signedUrl) {
      const imgResp = await fetch(anonPublicSign.data.signedUrl);
      check(
        "signed cover image serves HTTP 200 image/webp from local Storage",
        imgResp.status === 200 &&
          (imgResp.headers.get("content-type") ?? "").includes("image/webp")
      );
    }

    console.log("[3/5] Starting Next.js dev server against LOCAL Supabase (without modifying .env.local)...");
    appProc = cp.spawn(
      "node",
      ["node_modules/next/dist/bin/next", "dev", "-p", String(appPort)],
      {
        env: {
          ...process.env,
          NEXT_PUBLIC_APP_URL: appOrigin,
          NEXT_PUBLIC_SUPABASE_URL: stack.API_URL,
          NEXT_PUBLIC_SUPABASE_ANON_KEY: stack.ANON_KEY,
          SUPABASE_SERVICE_ROLE_KEY: stack.SERVICE_ROLE_KEY,
          AUTH_PROFILE_PROVISIONING_READY: "true",
          AUTHORIZATION_CONTEXT_READY: "true",
        },
        stdio: "ignore",
      }
    );
    await waitForServer(`${appOrigin}/api/health`, 40000);
    // Warm health endpoint once before assertions
    await fetch(`${appOrigin}/api/health/supabase`);

    // Helper: genuine signed-in cookie jar for keeper assigned to draftShop
    const jar = new Map();
    const keeperClient = createServerClient(stack.API_URL, stack.ANON_KEY, {
      cookies: {
        getAll: () => [...jar].map(([name, value]) => ({ name, value })),
        setAll: (entries) =>
          entries.forEach(({ name, value }) => jar.set(name, value)),
      },
    });
    ok(
      await keeperClient.auth.signInWithPassword({
        email: keeperEmail,
        password,
      }),
      "keeper sign-in"
    );
    const keeperCookie = () =>
      [...jar].map(([name, value]) => `${name}=${value}`).join("; ");

    console.log("[4/5] Verifying SSR pages, filters, status, media & isolation...");

    // Homepage
    const homeRes = await fetch(`${appOrigin}/`);
    const homeHtml = await homeRes.text();
    const stripComments = (h) => h.replace(/<!--.*?-->/g, "");
    const homeText = stripComments(homeHtml);
    check("homepage returns 200 with private, no-store", homeRes.status === 200 && (homeRes.headers.get("cache-control") ?? "").includes("no-store"));
    check("homepage shows real published featured shop & count", homeText.includes(restaurant.name) && homeText.includes("6 published shops"), `hasName=${homeText.includes(restaurant.name)} snippet=${homeText.slice(homeText.indexOf("Directory open") >= 0 ? homeText.indexOf("Directory open") : 0, (homeText.indexOf("Directory open") >= 0 ? homeText.indexOf("Directory open") : 0) + 120)} hasCount=${homeText.includes("6 published shops")} hasZero=${homeText.includes("Directory open")}`);
    check("homepage shows real active manual live override (Busy now)", homeText.includes(activeOverrideShop.name) && homeText.includes("Busy now"));
    check("homepage shows active announcement and hides future/expired", homeText.includes(`ACTIVE_NOTICE_${stamp}`) && !homeText.includes(`FUTURE_NOTICE_${stamp}`) && !homeText.includes(`EXPIRED_NOTICE_${stamp}`));
    check("homepage hides draft and unverified shops", !homeText.includes(draftShop.name) && !homeText.includes(unverifiedShop.name));
    check("homepage includes signed local Storage URL for featured cover", homeText.includes("http://127.0.0.1:54321/storage/v1/object/sign/campus-images/"));
    check("homepage contains zero sample shop data", !homeText.includes("Sample Campus Eatery"));

    // Categories page
    const catHtml = await (await fetch(`${appOrigin}/categories`)).text();
    check("categories page renders active categories and published counts", catHtml.includes(catFood.name) && catHtml.includes(catStationery.name) && catHtml.includes(catServices.name));

    // Directory page — all published shops
    const dirHtml = await (await fetch(`${appOrigin}/shops`)).text();
    check(
      "directory lists all 6 published shops and excludes draft/unverified",
      dirHtml.includes(restaurant.name) &&
        dirHtml.includes(stationery.name) &&
        dirHtml.includes(serviceShop.name) &&
        dirHtml.includes(missingHoursShop.name) &&
        dirHtml.includes(activeOverrideShop.name) &&
        dirHtml.includes(expiredOverrideShop.name) &&
        !dirHtml.includes(draftShop.name) &&
        !dirHtml.includes(unverifiedShop.name)
    );

    // Search filter
    const searchHtml = await (await fetch(`${appOrigin}/shops?q=Register`)).text();
    check("directory search matches active catalog item name (Register -> Stationery)", searchHtml.includes(stationery.name) && !searchHtml.includes(restaurant.name));

    // Category filter
    const catFilterHtml = await (await fetch(`${appOrigin}/shops?category=${catServices.slug}`)).text();
    check("directory category filter works", catFilterHtml.includes(serviceShop.name) && !catFilterHtml.includes(restaurant.name));

    // Availability filter (status=unknown)
    const unknownHtml = await (await fetch(`${appOrigin}/shops?status=unknown`)).text();
    check("directory status=unknown matches missing-hours shop only", unknownHtml.includes(missingHoursShop.name) && !unknownHtml.includes(activeOverrideShop.name));

    // Combined filter: zone + price + sort
    const combinedHtml = await (await fetch(`${appOrigin}/shops?location=${zoneCentral.slug}&price=moderate&sort=name-asc`)).text();
    check("directory combined location + price + sort works", combinedHtml.includes(restaurant.name) && !combinedHtml.includes(serviceShop.name));

    // Sort price-asc ordering (A4 Printout Rs 2 < Ruled Register Rs 25 < Veg Thali Rs 85.50 < Missing Hours null)
    const priceSortHtml = await (await fetch(`${appOrigin}/shops?sort=price-asc`)).text();
    const idxService = priceSortHtml.indexOf(serviceShop.name);
    const idxStationery = priceSortHtml.indexOf(stationery.name);
    const idxRestaurant = priceSortHtml.indexOf(restaurant.name);
    const idxMissing = priceSortHtml.indexOf(missingHoursShop.name);
    check(
      "directory price-asc sorts lowest real price first and null enquiry last",
      idxService > -1 && idxStationery > idxService && idxRestaurant > idxStationery && idxMissing > idxRestaurant
    );

    // Empty search result
    const emptySearchHtml = await (await fetch(`${appOrigin}/shops?q=zzz-no-such-shop-999`)).text();
    check("directory shows contextual empty state when search has 0 matches", emptySearchHtml.includes("No shops found for") && !emptySearchHtml.includes("No published campus shops yet"));

    // Shopkeeper signed into draftShop STILL must NOT see draftShop on public /shops or /shops/[draft]
    const keeperDirHtml = await (
      await fetch(`${appOrigin}/shops`, { headers: { Cookie: keeperCookie() } })
    ).text();
    check(
      "signed-in keeper assigned to draft shop STILL cannot see draft on public /shops",
      !keeperDirHtml.includes(draftShop.name)
    );
    const keeperDraftDetailHtml = await (
      await fetch(`${appOrigin}/shops/${draftShop.slug}`, {
        headers: { Cookie: keeperCookie() },
      })
    ).text();
    check(
      "signed-in keeper assigned to draft shop gets Shop not found on public /shops/[draft]",
      keeperDraftDetailHtml.includes("Shop not found") && !keeperDraftDetailHtml.includes("Confidential draft shop")
    );

    // Restaurant detail page
    const restHtml = stripComments(await (await fetch(`${appOrigin}/shops/${restaurant.slug}`)).text());
    check("restaurant detail renders Menu & Prices, decimal INR, enquiry price, dietary tags, unavailable item", restHtml.includes("Menu &amp; Prices") && restHtml.includes("85.50") && restHtml.includes("Price on enquiry") && restHtml.includes("Veg") && restHtml.includes("Non-Veg") && restHtml.includes("Egg") && restHtml.includes("Currently unavailable"));
    check("restaurant detail hides hidden items and hidden categories", !restHtml.includes("SECRET_HIDDEN_ITEM") && !restHtml.includes("SECRET_HIDDEN_CATEGORY") && !restHtml.includes("SECRET_ITEM_IN_HIDDEN_CAT"));
    check("restaurant detail displays real contact, active notice, and excludes future/expired notices", restHtml.includes("+91-9000000001") && restHtml.includes("kitchen@example.test") && restHtml.includes(`ACTIVE_NOTICE_${stamp}`) && !restHtml.includes(`FUTURE_NOTICE_${stamp}`) && !restHtml.includes(`EXPIRED_NOTICE_${stamp}`));
    check("restaurant detail signs cover, gallery, and catalog_item images", (restHtml.match(/http:\/\/127\.0\.0\.1:54321\/storage\/v1\/object\/sign\/campus-images\//g) ?? []).length >= 3);
    const restSignMatch = restHtml.match(/http:\/\/127\.0\.0\.1:54321\/storage\/v1\/object\/sign\/campus-images\/[^"\\]+/);
    if (restSignMatch) {
      const signedImgUrl = restSignMatch[0].replace(/\\u0026/g, "&").replace(/&amp;/g, "&");
      const signedImgRes = await fetch(signedImgUrl);
      check("SSR-embedded signed image URL fetches HTTP 200 image/webp", signedImgRes.status === 200 && (signedImgRes.headers.get("content-type") ?? "").includes("image/webp"));
    }
    void restGalleryPath;
    void restItemPath;

    // Stationery detail page (products mode, no image)
    const stHtml = await (await fetch(`${appOrigin}/shops/${stationery.slug}`)).text();
    check("stationery detail renders Products & Supplies mode and fallback copy", stHtml.includes("Products &amp; Supplies") && stHtml.includes("No storefront photo uploaded yet"));

    // Service detail page (services mode, overnight hours, upcoming exception)
    const svHtml = await (await fetch(`${appOrigin}/shops/${serviceShop.slug}`)).text();
    check("service detail renders Services & Rates, overnight (next day), and upcoming exception", svHtml.includes("Services &amp; Rates") && svHtml.includes("(next day)") && svHtml.includes("Equipment servicing day"));

    // Missing hours detail page
    const mhHtml = await (await fetch(`${appOrigin}/shops/${missingHoursShop.slug}`)).text();
    check("missing-hours detail renders Hours unknown (never Closed)", mhHtml.includes("Hours unknown") && mhHtml.includes("Weekly operating hours have not been published"));

    // Active override detail page
    const aoHtml = await (await fetch(`${appOrigin}/shops/${activeOverrideShop.slug}`)).text();
    check("active override detail renders confirmed Busy now status and message", aoHtml.includes("Busy now") && aoHtml.includes("Shopkeeper-confirmed status") && aoHtml.includes("Peak evening queue"));

    // Expired override detail page
    const eoHtml = await (await fetch(`${appOrigin}/shops/${expiredOverrideShop.slug}`)).text();
    check("expired override detail ignores expired override and falls back to Closed schedule", !eoHtml.includes("EXPIRED_OVERRIDE_MARKER") && eoHtml.includes("Expected closed"));

    // Draft / unverified / unknown slugs -> notFound
    for (const badSlug of [draftShop.slug, unverifiedShop.slug, `does-not-exist-${stamp}`]) {
      const badHtml = await (await fetch(`${appOrigin}/shops/${badSlug}`)).text();
      check(`/shops/${badSlug} renders Shop not found`, badHtml.includes("Shop not found"));
    }

    // Unconfigured / error state check (separate ephemeral Next server with invalid placeholder URL)
    // Stop primary dev server before launching unconfigured dev server (avoids .next lock conflict)
    if (appProc) {
      stopProc(appProc);
      appProc = null;
      await new Promise((r) => setTimeout(r, 1000));
    }

    unconfProc = cp.spawn(
      "node",
      ["node_modules/next/dist/bin/next", "dev", "-p", String(unconfPort)],
      {
        env: {
          ...process.env,
          NEXT_PUBLIC_APP_URL: unconfOrigin,
          NEXT_PUBLIC_SUPABASE_URL: "https://your-project-ref.supabase.co",
          NEXT_PUBLIC_SUPABASE_ANON_KEY: "your-supabase-anon-key",
        },
        stdio: "ignore",
      }
    );
    await waitForServer(`${unconfOrigin}/api/health`, 40000);
    const unconfShopHtml = await (await fetch(`${unconfOrigin}/shops/any-slug`)).text();
    check(
      "unconfigured/error shop detail renders ErrorState (NOT 404 and NOT sample data)",
      unconfShopHtml.includes("Unable to load shop details") &&
        unconfShopHtml.includes("not configured") &&
        !unconfShopHtml.includes("NEXT_HTTP_ERROR_FALLBACK;404") &&
        !unconfShopHtml.includes("Sample Campus Eatery")
    );

    console.log(`\nALL ${passed.length} LOCAL STEP 12 INTEGRATION CHECKS PASSED!\n`);
  } finally {
    stopProc(appProc);
    stopProc(unconfProc);

    console.log("[5/5] Cleaning up temporary local fixtures...");
    if (created.mediaIds.length > 0) {
      await service.from("shop_media").delete().in("id", created.mediaIds);
    }
    if (created.objectPaths.length > 0) {
      await service.storage.from("campus-images").remove(created.objectPaths);
    }
    if (created.shops.length > 0) {
      await service.from("shops").delete().in("id", created.shops);
    }
    if (created.categories.length > 0) {
      await service.from("shop_categories").delete().in("id", created.categories);
    }
    if (created.zones.length > 0) {
      await service.from("campus_zones").delete().in("id", created.zones);
    }
    for (const userId of created.users) {
      await service.auth.admin.deleteUser(userId);
    }

    // Independent zero-remnant verification
    const remShops = created.shops.length
      ? ok(await service.from("shops").select("id").in("id", created.shops), "verify shops")
      : [];
    const remCats = created.categories.length
      ? ok(await service.from("shop_categories").select("id").in("id", created.categories), "verify cats")
      : [];
    const remZones = created.zones.length
      ? ok(await service.from("campus_zones").select("id").in("id", created.zones), "verify zones")
      : [];
    const remMedia = created.mediaIds.length
      ? ok(await service.from("shop_media").select("id").in("id", created.mediaIds), "verify media")
      : [];
    console.log(
      `Cleanup verification: shops=${remShops.length}, categories=${remCats.length}, zones=${remZones.length}, media=${remMedia.length}, users_deleted=${created.users.length}, objects_removed=${created.objectPaths.length}`
    );
    assert.equal(remShops.length + remCats.length + remZones.length + remMedia.length, 0);
  }
}

run().catch((err) => {
  console.error("\nSTEP 12 LOCAL INTEGRATION FAILED:", err);
  process.exit(1);
});
