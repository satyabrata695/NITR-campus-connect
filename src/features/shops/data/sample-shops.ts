import type {
  PriceRange,
  Shop,
  ShopAvailability,
  ShopCategory,
  ShopLocationZone,
  ShopSortOption,
  ShopType,
} from "../types/shop";

/**
 * =============================================================================
 * ILLUSTRATIVE DEMONSTRATION DATA ONLY (Step 4)
 *
 * All entries below are clearly labelled sample shops so the directory UI,
 * search, filtering, and sorting can be tested before Supabase integration.
 * No real NIT Rourkela shop names, verified ratings, or live statuses are used.
 * =============================================================================
 */

export const SHOP_CATEGORIES: ShopCategory[] = [
  {
    slug: "restaurants-food",
    label: "Restaurants & Food",
    description: "Full meals, thalis, rolls, and everyday campus dining",
  },
  {
    slug: "cafes-snacks",
    label: "Cafes & Snacks",
    description: "Coffee, tea stalls, shakes, and quick evening bites",
  },
  {
    slug: "stationery-bookshops",
    label: "Stationery & Bookshops",
    description: "Notebooks, lab records, drawing instruments, and textbooks",
  },
  {
    slug: "printing-photocopy",
    label: "Printing & Photocopy",
    description: "Black & white or colour prints, spiral binding, and scans",
  },
  {
    slug: "grocery-daily-needs",
    label: "Grocery & Daily Needs",
    description: "Hostel essentials, toiletries, fruits, and packaged goods",
  },
  {
    slug: "clothing-accessories",
    label: "Clothing & Accessories",
    description: "Apparel, tailoring, footwear, and everyday campus accessories",
  },
  {
    slug: "electronics-repair",
    label: "Electronics & Repair",
    description: "Phone/laptop accessories, chargers, and quick device repairs",
  },
  {
    slug: "other-shops",
    label: "Other Shops",
    description: "Cycle supplies, opticals, gifts, and general campus stores",
  },
];

export const SHOP_AVAILABILITY_OPTIONS: {
  value: ShopAvailability;
  label: string;
}[] = [
  { value: "open", label: "Open Now (Sample)" },
  { value: "closed", label: "Closed (Sample)" },
  { value: "temporarily_unavailable", label: "Temporarily Unavailable (Sample)" },
];

export const SHOP_PRICE_RANGE_OPTIONS: {
  value: PriceRange;
  label: string;
}[] = [
  { value: "budget", label: "₹ · Budget-friendly" },
  { value: "moderate", label: "₹₹ · Moderate" },
  { value: "higher", label: "₹₹₹ · Higher range" },
];

export const SHOP_LOCATION_OPTIONS: {
  value: ShopLocationZone;
  label: string;
}[] = [
  { value: "central-campus", label: "Central Campus Zone" },
  { value: "academic-zone", label: "Academic Zone" },
  { value: "hostel-zone", label: "Hostel Zone" },
  { value: "back-post-area", label: "Back Post Area" },
  { value: "campus-market", label: "Campus Market Area" },
];

export const SHOP_TYPE_OPTIONS: {
  value: ShopType;
  label: string;
}[] = [
  { value: "restaurant", label: "Restaurant / Eatery" },
  { value: "cafe-canteen", label: "Café / Night Canteen" },
  { value: "print-stationery", label: "Print & Stationery" },
  { value: "retail-store", label: "Retail / Essentials Store" },
  { value: "repair-service", label: "Repair & Utility Shop" },
];

export const SHOP_SORT_OPTIONS: {
  value: ShopSortOption;
  label: string;
}[] = [
  { value: "recommended", label: "Recommended" },
  { value: "name-asc", label: "Name: A–Z" },
  { value: "name-desc", label: "Name: Z–A" },
  { value: "newest", label: "Recently Added" },
  { value: "price-asc", label: "Price: Low to High" },
];

export const SAMPLE_SHOPS: Shop[] = [
  {
    id: "sample-shop-01",
    slug: "sample-campus-eatery",
    name: "Sample Campus Eatery",
    categorySlug: "restaurants-food",
    categoryLabel: "Restaurants & Food",
    shopType: "restaurant",
    shopTypeLabel: "Restaurant / Eatery",
    shortDescription:
      "Illustrative sample dining outlet serving student thalis, parathas, fried rice, and daily lunch combos.",
    offerings: ["Thali", "Paratha", "Fried Rice", "Noodles", "Lunch Combos"],
    location: {
      zone: "central-campus",
      zoneLabel: "Central Campus Zone",
      landmark: "Central Activity Area (Sample)",
    },
    hoursLabel: "08:00 AM – 10:00 PM",
    availability: "open",
    priceRange: "budget",
    priceRangeLabel: "₹ · Budget",
    startingPrice: 40,
    isFeatured: true,
    addedAt: "2026-01-10",
    isSample: true,
  },
  {
    id: "sample-shop-02",
    slug: "sample-evening-cafe",
    name: "Sample Evening Cafe & Brew",
    categorySlug: "cafes-snacks",
    categoryLabel: "Cafes & Snacks",
    shopType: "cafe-canteen",
    shopTypeLabel: "Café / Night Canteen",
    shortDescription:
      "Illustrative sample cafe offering filter coffee, cold brew, grilled sandwiches, and light evening snacks.",
    offerings: ["Coffee", "Cold Coffee", "Tea", "Sandwiches", "Shakes"],
    location: {
      zone: "hostel-zone",
      zoneLabel: "Hostel Zone",
      landmark: "Hostel Walkway Plaza (Sample)",
    },
    hoursLabel: "03:30 PM – 11:30 PM",
    availability: "open",
    priceRange: "budget",
    priceRangeLabel: "₹ · Budget",
    startingPrice: 20,
    isFeatured: true,
    addedAt: "2026-02-02",
    isSample: true,
  },
  {
    id: "sample-shop-03",
    slug: "sample-print-stationery-hub",
    name: "Sample Print & Binding Studio",
    categorySlug: "printing-photocopy",
    categoryLabel: "Printing & Photocopy",
    shopType: "print-stationery",
    shopTypeLabel: "Print & Stationery",
    shortDescription:
      "Illustrative sample print shop for high-speed photocopying, colour prints, thesis spiral binding, and lamination.",
    offerings: ["Printing", "Photocopy", "Spiral Binding", "Lamination", "Scanning"],
    location: {
      zone: "academic-zone",
      zoneLabel: "Academic Zone",
      landmark: "Near Lecture Complex (Sample)",
    },
    hoursLabel: "09:00 AM – 08:30 PM",
    availability: "temporarily_unavailable",
    priceRange: "budget",
    priceRangeLabel: "₹ · Budget",
    startingPrice: 2,
    isNew: true,
    addedAt: "2026-02-18",
    isSample: true,
  },
  {
    id: "sample-shop-04",
    slug: "sample-academic-bookshop",
    name: "Sample Academic Books & Stationery",
    categorySlug: "stationery-bookshops",
    categoryLabel: "Stationery & Bookshops",
    shopType: "print-stationery",
    shopTypeLabel: "Print & Stationery",
    shortDescription:
      "Illustrative sample bookshop stocking engineering notebooks, lab manuals, graph sheets, and drawing kits.",
    offerings: ["Notebooks", "Lab Records", "Engineering Drawing Kit", "Calculators", "Pens"],
    location: {
      zone: "academic-zone",
      zoneLabel: "Academic Zone",
      landmark: "Academic Core Passage (Sample)",
    },
    hoursLabel: "09:30 AM – 07:30 PM",
    availability: "open",
    priceRange: "budget",
    priceRangeLabel: "₹ · Budget",
    startingPrice: 15,
    addedAt: "2026-01-15",
    isSample: true,
  },
  {
    id: "sample-shop-05",
    slug: "sample-night-canteen",
    name: "Sample Hostel Night Canteen",
    categorySlug: "cafes-snacks",
    categoryLabel: "Cafes & Snacks",
    shopType: "cafe-canteen",
    shopTypeLabel: "Café / Night Canteen",
    shortDescription:
      "Illustrative sample late-night canteen for rolls, maggi, omelettes, and hot tea during study hours.",
    offerings: ["Night Canteen", "Maggi", "Egg Roll", "Tea", "Paratha"],
    location: {
      zone: "hostel-zone",
      zoneLabel: "Hostel Zone",
      landmark: "Residential Courtyard (Sample)",
    },
    hoursLabel: "09:00 PM – 02:00 AM",
    availability: "closed",
    priceRange: "budget",
    priceRangeLabel: "₹ · Budget",
    startingPrice: 25,
    addedAt: "2026-01-20",
    isSample: true,
  },
  {
    id: "sample-shop-06",
    slug: "sample-campus-supermart",
    name: "Sample Daily Needs & Grocery Mart",
    categorySlug: "grocery-daily-needs",
    categoryLabel: "Grocery & Daily Needs",
    shopType: "retail-store",
    shopTypeLabel: "Retail / Essentials Store",
    shortDescription:
      "Illustrative sample general store with packaged snacks, beverages, toiletries, buckets, and hostel supplies.",
    offerings: ["Groceries", "Toiletries", "Biscuits", "Milk & Dairy", "Hostel Essentials"],
    location: {
      zone: "campus-market",
      zoneLabel: "Campus Market Area",
      landmark: "Market Complex Block A (Sample)",
    },
    hoursLabel: "07:30 AM – 09:30 PM",
    availability: "open",
    priceRange: "moderate",
    priceRangeLabel: "₹₹ · Moderate",
    startingPrice: 10,
    isFeatured: true,
    addedAt: "2026-01-25",
    isSample: true,
  },
  {
    id: "sample-shop-07",
    slug: "sample-south-north-kitchen",
    name: "Sample Multi-Cuisine Campus Kitchen",
    categorySlug: "restaurants-food",
    categoryLabel: "Restaurants & Food",
    shopType: "restaurant",
    shopTypeLabel: "Restaurant / Eatery",
    shortDescription:
      "Illustrative sample family-style campus restaurant offering dosas, paneer bowls, biryani, and group meals.",
    offerings: ["Dosa", "Biryani", "Paneer Curry", "South Indian", "Dinner"],
    location: {
      zone: "back-post-area",
      zoneLabel: "Back Post Area",
      landmark: "Near Back Post Road (Sample)",
    },
    hoursLabel: "11:00 AM – 10:30 PM",
    availability: "open",
    priceRange: "moderate",
    priceRangeLabel: "₹₹ · Moderate",
    startingPrice: 75,
    addedAt: "2026-02-05",
    isSample: true,
  },
  {
    id: "sample-shop-08",
    slug: "sample-campus-apparel-tailor",
    name: "Sample Campus Apparel & Tailoring",
    categorySlug: "clothing-accessories",
    categoryLabel: "Clothing & Accessories",
    shopType: "retail-store",
    shopTypeLabel: "Retail / Essentials Store",
    shortDescription:
      "Illustrative sample store for casual wear, lab coats, alterations, umbrellas, and everyday accessories.",
    offerings: ["Lab Coats", "Alterations", "T-Shirts", "Umbrellas", "Tailoring"],
    location: {
      zone: "campus-market",
      zoneLabel: "Campus Market Area",
      landmark: "Market Complex Block B (Sample)",
    },
    hoursLabel: "10:00 AM – 08:00 PM",
    availability: "closed",
    priceRange: "moderate",
    priceRangeLabel: "₹₹ · Moderate",
    startingPrice: 120,
    addedAt: "2026-01-28",
    isSample: true,
  },
  {
    id: "sample-shop-09",
    slug: "sample-tech-repair-corner",
    name: "Sample Tech Accessories & Repair Desk",
    categorySlug: "electronics-repair",
    categoryLabel: "Electronics & Repair",
    shopType: "repair-service",
    shopTypeLabel: "Repair & Utility Shop",
    shortDescription:
      "Illustrative sample electronics shop for USB-C cables, adapters, laptop servicing, and screen guards.",
    offerings: ["Chargers", "Laptop Repair", "Phone Screen Guard", "Earphones", "LAN Cables"],
    location: {
      zone: "back-post-area",
      zoneLabel: "Back Post Area",
      landmark: "Back Post Commercial Row (Sample)",
    },
    hoursLabel: "10:30 AM – 08:30 PM",
    availability: "open",
    priceRange: "higher",
    priceRangeLabel: "₹₹₹ · Higher",
    startingPrice: 150,
    isNew: true,
    addedAt: "2026-02-20",
    isSample: true,
  },
  {
    id: "sample-shop-10",
    slug: "sample-cycle-care-store",
    name: "Sample Cycle Care & Campus Essentials",
    categorySlug: "other-shops",
    categoryLabel: "Other Shops",
    shopType: "repair-service",
    shopTypeLabel: "Repair & Utility Shop",
    shortDescription:
      "Illustrative sample utility shop offering bicycle locks, puncture fixes, spare tubes, and air refilling.",
    offerings: ["Cycle Repair", "Bicycle Locks", "Puncture Fix", "Spare Tubes"],
    location: {
      zone: "hostel-zone",
      zoneLabel: "Hostel Zone",
      landmark: "Near Hostel Cycle Stand (Sample)",
    },
    hoursLabel: "08:30 AM – 07:00 PM",
    availability: "temporarily_unavailable",
    priceRange: "budget",
    priceRangeLabel: "₹ · Budget",
    startingPrice: 30,
    addedAt: "2026-02-11",
    isSample: true,
  },
  {
    id: "sample-shop-11",
    slug: "sample-fresh-fruit-juice-bar",
    name: "Sample Fruit & Juice Corner",
    categorySlug: "grocery-daily-needs",
    categoryLabel: "Grocery & Daily Needs",
    shopType: "cafe-canteen",
    shopTypeLabel: "Café / Night Canteen",
    shortDescription:
      "Illustrative sample fruit stall providing seasonal cut fruits, fresh juices, and coconut water.",
    offerings: ["Fresh Juice", "Seasonal Fruits", "Coconut Water", "Fruit Bowls"],
    location: {
      zone: "central-campus",
      zoneLabel: "Central Campus Zone",
      landmark: "Central Lawn Corner (Sample)",
    },
    hoursLabel: "08:00 AM – 08:00 PM",
    availability: "open",
    priceRange: "budget",
    priceRangeLabel: "₹ · Budget",
    startingPrice: 30,
    addedAt: "2026-02-14",
    isSample: true,
  },
  {
    id: "sample-shop-12",
    slug: "sample-campus-opticals-gifts",
    name: "Sample Opticals & Gift Emporium",
    categorySlug: "other-shops",
    categoryLabel: "Other Shops",
    shopType: "retail-store",
    shopTypeLabel: "Retail / Essentials Store",
    shortDescription:
      "Illustrative sample store for spectacle adjustments, lens cleaning, greeting cards, and gift items.",
    offerings: ["Opticals", "Frame Repair", "Gift Items", "Watches"],
    location: {
      zone: "campus-market",
      zoneLabel: "Campus Market Area",
      landmark: "Market Complex Ground Floor (Sample)",
    },
    hoursLabel: "10:00 AM – 07:30 PM",
    availability: "closed",
    priceRange: "higher",
    priceRangeLabel: "₹₹₹ · Higher",
    addedAt: "2026-02-22",
    isNew: true,
    isSample: true,
  },
];
