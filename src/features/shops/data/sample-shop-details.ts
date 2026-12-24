import { buildStandardWeek } from "../lib/operating-hours";
import type { Shop, ShopDetail } from "../types/shop";
import { SAMPLE_SHOPS } from "./sample-shops";

/**
 * =============================================================================
 * ILLUSTRATIVE SHOP DETAIL DATA ONLY (Step 5)
 *
 * Extends SAMPLE_SHOPS by slug with structured menus/products/services,
 * weekly operating hours (including multi-session & overnight schedules),
 * and sample shop announcements. No real NITR contacts, coordinates, or
 * live statuses are included.
 * =============================================================================
 */

type ShopDetailExtension = Omit<ShopDetail, keyof Shop>;

const SHOP_DETAIL_EXTENSIONS: Record<string, ShopDetailExtension> = {
  "sample-campus-eatery": {
    longDescription:
      "Illustrative demonstration profile for a student-focused campus dining outlet serving everyday breakfast, lunch thalis, and evening fast food. Designed to show multi-category restaurant menus, dietary indicators, and split dining sessions.",
    catalogMode: "menu",
    catalogCategories: [
      { id: "main-course", name: "Main Course", description: "Thalis, rice bowls, and combos" },
      { id: "snacks", name: "Snacks & Rolls", description: "Quick bites between classes" },
      { id: "beverages", name: "Beverages", description: "Hot tea, lassi, and cold drinks" },
    ],
    catalogItems: [
      {
        id: "eatery-1",
        categoryId: "main-course",
        name: "Student Veg Thali (Sample)",
        description: "Steamed rice, dal, seasonal sabzi, two rotis, salad, and pickle.",
        price: 75,
        unit: "plate",
        availability: "available",
        dietary: "veg",
        isFeatured: true,
      },
      {
        id: "eatery-2",
        categoryId: "main-course",
        name: "Paneer Butter Masala Bowl (Sample)",
        description: "Cottage cheese gravy served with jeera rice or two parathas.",
        price: 110,
        originalPrice: 125,
        unit: "bowl",
        availability: "available",
        dietary: "veg",
        isFeatured: true,
      },
      {
        id: "eatery-3",
        categoryId: "main-course",
        name: "Chicken Fried Rice (Sample)",
        description: "Wok-tossed rice with shredded chicken, vegetables, and mild spices.",
        price: 120,
        unit: "plate",
        availability: "low_stock",
        dietary: "non-veg",
      },
      {
        id: "eatery-4",
        categoryId: "snacks",
        name: "Aloo Paratha with Curd (Sample)",
        description: "Two stuffed wheat parathas served hot with curd and pickle.",
        price: 55,
        unit: "plate",
        availability: "available",
        dietary: "veg",
      },
      {
        id: "eatery-5",
        categoryId: "snacks",
        name: "Double Egg Roll (Sample)",
        description: "Flaky paratha roll with double egg, sliced onions, and mint chutney.",
        price: 60,
        unit: "roll",
        availability: "out_of_stock",
        dietary: "egg",
      },
      {
        id: "eatery-6",
        categoryId: "beverages",
        name: "Masala Chai (Sample)",
        description: "Freshly brewed ginger-cardamom tea.",
        price: 15,
        unit: "cup",
        availability: "available",
        dietary: "veg",
      },
      {
        id: "eatery-7",
        categoryId: "beverages",
        name: "Sweet Lassi (Sample)",
        description: "Chilled whisked curd drink served in a tall glass.",
        price: 40,
        unit: "glass",
        availability: "available",
        dietary: "veg",
        isNew: true,
      },
    ],
    operatingHours: buildStandardWeek(
      [
        { open: "08:00", close: "15:00" },
        { open: "17:00", close: "22:00" },
      ],
      {
        sunday: [{ open: "09:00", close: "21:30" }],
      }
    ),
    locationDescription:
      "Illustrative location in the Central Campus Zone, along the main student walkway near the activity area.",
    contactNote: "Sample profile — verified shopkeeper contact details will appear after onboarding.",
    lastUpdatedLabel: "Sample preview · Not live data",
    announcements: [
      {
        id: "eatery-ann-1",
        title: "Sample Menu Update: Evening Snacks Counter",
        summary:
          "Illustrative announcement showing how shopkeepers can post daily specials or temporary counter hours.",
        publishedAt: "Sample · Today",
      },
    ],
  },

  "sample-evening-cafe": {
    longDescription:
      "Illustrative campus cafe profile highlighting beverages, grilled sandwiches, and light evening snacks for study breaks.",
    catalogMode: "menu",
    catalogCategories: [
      { id: "coffee-tea", name: "Coffee & Tea" },
      { id: "shakes", name: "Cold Shakes" },
      { id: "quick-bites", name: "Sandwiches & Bites" },
    ],
    catalogItems: [
      {
        id: "cafe-1",
        categoryId: "coffee-tea",
        name: "Classic Cold Coffee (Sample)",
        description: "Blended iced coffee with milk and light cocoa dusting.",
        price: 55,
        unit: "glass",
        availability: "available",
        dietary: "veg",
        isFeatured: true,
      },
      {
        id: "cafe-2",
        categoryId: "coffee-tea",
        name: "Filter Coffee (Sample)",
        description: "Strong South Indian decoction coffee served hot.",
        price: 25,
        unit: "cup",
        availability: "available",
        dietary: "veg",
      },
      {
        id: "cafe-3",
        categoryId: "shakes",
        name: "Chocolate Oreo Shake (Sample)",
        description: "Thick chilled chocolate shake blended with crushed cookies.",
        price: 75,
        unit: "glass",
        availability: "low_stock",
        dietary: "veg",
        isNew: true,
      },
      {
        id: "cafe-4",
        categoryId: "quick-bites",
        name: "Veg Cheese Grilled Sandwich (Sample)",
        description: "Toasted bread filled with spiced vegetables and melted cheese.",
        price: 60,
        unit: "plate",
        availability: "available",
        dietary: "veg",
        isFeatured: true,
      },
      {
        id: "cafe-5",
        categoryId: "quick-bites",
        name: "Brownie Slice (Sample)",
        description: "Warm dark-chocolate walnut brownie.",
        price: 50,
        unit: "piece",
        availability: "out_of_stock",
        dietary: "egg",
      },
    ],
    operatingHours: buildStandardWeek([{ open: "15:30", close: "23:30" }]),
    locationDescription:
      "Illustrative cafe location along the Hostel Zone Walkway Plaza with outdoor seating.",
    contactNote: "Sample profile — verified shopkeeper contact details will appear after onboarding.",
    lastUpdatedLabel: "Sample preview · Not live data",
    announcements: [
      {
        id: "cafe-ann-1",
        title: "Sample Notice: Evening Brew Timings",
        summary: "Illustrative shop update noting extended evening hours during campus events.",
        publishedAt: "Sample · 3h ago",
      },
    ],
  },

  "sample-print-stationery-hub": {
    longDescription:
      "Illustrative document printing and binding desk profile demonstrating non-restaurant service/rate categories such as photocopying, colour printing, and thesis binding.",
    catalogMode: "services",
    catalogCategories: [
      { id: "printing", name: "Printing & Photocopy" },
      { id: "binding", name: "Binding & Lamination" },
      { id: "supplies", name: "Quick Supplies" },
    ],
    catalogItems: [
      {
        id: "print-1",
        categoryId: "printing",
        name: "A4 Black & White Printout (Sample)",
        description: "Single-side laser print on standard 75 GSM paper.",
        price: 2,
        unit: "page",
        availability: "available",
        isFeatured: true,
      },
      {
        id: "print-2",
        categoryId: "printing",
        name: "A4 Colour Printout (Sample)",
        description: "High-resolution colour print for charts, posters, and reports.",
        price: 10,
        unit: "page",
        availability: "available",
      },
      {
        id: "print-3",
        categoryId: "binding",
        name: "Spiral Binding (Sample)",
        description: "Clear front cover and card back cover for lab reports and notes.",
        price: 35,
        unit: "book",
        availability: "available",
        isFeatured: true,
      },
      {
        id: "print-4",
        categoryId: "binding",
        name: "Hardbound Thesis Binding (Sample)",
        description: "Embossing and cloth hard-binding for project dissertations.",
        price: 180,
        unit: "copy",
        availability: "low_stock",
      },
      {
        id: "print-5",
        categoryId: "supplies",
        name: "A4 Transparent File Folder (Sample)",
        description: "Button-closure polypropylene document folder.",
        price: 20,
        unit: "piece",
        availability: "out_of_stock",
      },
    ],
    operatingHours: buildStandardWeek([{ open: "09:00", close: "20:30" }], {
      sunday: "closed",
    }),
    locationDescription:
      "Illustrative location in the Academic Zone near the Lecture Complex entrance.",
    contactNote: "Sample profile — verified shopkeeper contact details will appear after onboarding.",
    lastUpdatedLabel: "Sample preview · Not live data",
    announcements: [
      {
        id: "print-ann-1",
        title: "Sample Notice: Short Printer Maintenance Break",
        summary: "Illustrative temporary-unavailability notice explaining why a print desk is briefly paused.",
        publishedAt: "Sample · Today",
      },
    ],
  },

  "sample-academic-bookshop": {
    longDescription:
      "Illustrative stationery and academic bookshop demonstrating product categories for notebooks, engineering drawing instruments, and lab manuals.",
    catalogMode: "products",
    catalogCategories: [
      { id: "notebooks", name: "Notebooks & Paper" },
      { id: "instruments", name: "Drawing & Calculators" },
      { id: "pens", name: "Pens & Desk Essentials" },
    ],
    catalogItems: [
      {
        id: "book-1",
        categoryId: "notebooks",
        name: "A4 Spiral Register 300 Pages (Sample)",
        description: "Ruled spiral-bound notebook suitable for semester lecture notes.",
        price: 95,
        unit: "piece",
        availability: "available",
        isFeatured: true,
      },
      {
        id: "book-2",
        categoryId: "notebooks",
        name: "Practical Lab Record Book (Sample)",
        description: "One-side ruled, one-side plain hardcover laboratory record.",
        price: 65,
        unit: "piece",
        availability: "available",
      },
      {
        id: "book-3",
        categoryId: "instruments",
        name: "Engineering Mini-Drafter Set (Sample)",
        description: "Standard drawing board drafter with protective pouch.",
        price: 420,
        unit: "set",
        availability: "low_stock",
        isFeatured: true,
      },
      {
        id: "book-4",
        categoryId: "pens",
        name: "Gel Pen Pack of 5 (Sample)",
        description: "Smooth 0.5mm blue waterproof ink pens.",
        price: 45,
        unit: "pack",
        availability: "available",
      },
    ],
    operatingHours: buildStandardWeek([{ open: "09:30", close: "19:30" }], {
      sunday: "closed",
    }),
    locationDescription:
      "Illustrative stationery store located along the Academic Core Passage.",
    contactNote: "Sample profile — verified shopkeeper contact details will appear after onboarding.",
    lastUpdatedLabel: "Sample preview · Not live data",
    announcements: [],
  },

  "sample-night-canteen": {
    longDescription:
      "Illustrative hostel night canteen profile demonstrating overnight operating hours (opening at 9:00 PM and closing at 2:00 AM the next day).",
    catalogMode: "menu",
    catalogCategories: [
      { id: "late-night", name: "Late-Night Specials" },
      { id: "rolls-paratha", name: "Rolls & Parathas" },
      { id: "hot-drinks", name: "Hot Beverages" },
    ],
    catalogItems: [
      {
        id: "nc-1",
        categoryId: "late-night",
        name: "Butter Cheese Maggi (Sample)",
        description: "Masala noodles finished with butter and grated cheese.",
        price: 45,
        unit: "bowl",
        availability: "available",
        dietary: "veg",
        isFeatured: true,
      },
      {
        id: "nc-2",
        categoryId: "rolls-paratha",
        name: "Paneer Tikka Roll (Sample)",
        description: "Spiced paneer cubes wrapped in a crisp paratha.",
        price: 70,
        unit: "roll",
        availability: "available",
        dietary: "veg",
      },
      {
        id: "nc-3",
        categoryId: "rolls-paratha",
        name: "Bread Omelette (Sample)",
        description: "Two-egg masala omelette toasted with two bread slices.",
        price: 40,
        unit: "plate",
        availability: "available",
        dietary: "egg",
      },
      {
        id: "nc-4",
        categoryId: "hot-drinks",
        name: "Kulhad Chai (Sample)",
        description: "Strong late-night tea served hot.",
        price: 20,
        unit: "cup",
        availability: "available",
        dietary: "veg",
      },
    ],
    operatingHours: buildStandardWeek([
      { open: "21:00", close: "02:00", isOvernight: true },
    ]),
    locationDescription:
      "Illustrative night canteen situated in the Residential Courtyard inside the Hostel Zone.",
    contactNote: "Sample profile — verified shopkeeper contact details will appear after onboarding.",
    lastUpdatedLabel: "Sample preview · Not live data",
    announcements: [],
  },
};

function buildDefaultExtension(shop: Shop): ShopDetailExtension {
  const isFood =
    shop.categorySlug === "restaurants-food" ||
    shop.categorySlug === "cafes-snacks";
  const isService = shop.shopType === "repair-service";

  return {
    longDescription: `${shop.shortDescription} This illustrative profile demonstrates how verified details, operating hours, and catalog items will appear for ${shop.categoryLabel.toLowerCase()} listings.`,
    catalogMode: isFood ? "menu" : isService ? "services" : "products",
    catalogCategories: [
      {
        id: "featured-catalog",
        name: isFood ? "Popular Dishes" : isService ? "Core Services" : "Featured Items",
        description: "Illustrative sample entries for this shop category",
      },
    ],
    catalogItems: shop.offerings.map((offering, index) => ({
      id: `${shop.id}-item-${index + 1}`,
      categoryId: "featured-catalog",
      name: `${offering} (Sample)`,
      description: `Illustrative ${offering.toLowerCase()} listing showing structured pricing and availability.`,
      price: (shop.startingPrice ?? 50) + index * 25,
      availability:
        index === shop.offerings.length - 1 && shop.offerings.length > 3
          ? "out_of_stock"
          : "available",
      dietary: isFood ? "veg" : undefined,
      isFeatured: index === 0,
    })),
    operatingHours: buildStandardWeek([{ open: "09:30", close: "20:00" }], {
      sunday: shop.availability === "closed" ? "closed" : [{ open: "10:00", close: "19:00" }],
    }),
    locationDescription: `Illustrative listing located at ${shop.location.landmark} within the ${shop.location.zoneLabel}.`,
    contactNote:
      "Sample profile — verified shopkeeper contact details will appear after onboarding.",
    lastUpdatedLabel: "Sample preview · Not live data",
    announcements: [],
  };
}

export function getAllShopSlugs(): string[] {
  return SAMPLE_SHOPS.map((shop) => shop.slug);
}

export function getShopDetailBySlug(slug: string): ShopDetail | undefined {
  const baseShop = SAMPLE_SHOPS.find((shop) => shop.slug === slug);
  if (!baseShop) return undefined;

  const extension =
    SHOP_DETAIL_EXTENSIONS[slug] ?? buildDefaultExtension(baseShop);

  return {
    ...baseShop,
    ...extension,
  };
}
