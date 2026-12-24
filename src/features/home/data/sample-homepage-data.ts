import type { OpeningStatus } from "@/components/shared/status-indicators";
import { PUBLIC_ROUTES } from "@/config/routes";

/**
 * =============================================================================
 * ILLUSTRATIVE DEMONSTRATION DATA ONLY
 *
 * This file isolates placeholder/sample content for the Step 3 homepage so it
 * can be cleanly replaced with Supabase queries in later steps.
 *
 * Do NOT treat any entry below as live campus status, verified NIT Rourkela
 * shop data, or official institutional announcements.
 * =============================================================================
 */

export interface QuickCategoryItem {
  slug: string;
  title: string;
  description: string;
  countLabel: string;
  href: string;
  iconKey:
    | "utensils"
    | "coffee"
    | "book"
    | "printer"
    | "shopping-bag"
    | "wrench"
    | "dumbbell"
    | "building";
}

export const QUICK_DISCOVERY_CATEGORIES: QuickCategoryItem[] = [
  {
    slug: "restaurants-food",
    title: "Restaurants & Food",
    description: "Meals, thalis, rolls, and campus eateries",
    countLabel: "Browse",
    href: `${PUBLIC_ROUTES.SHOPS}?category=restaurants-food`,
    iconKey: "utensils",
  },
  {
    slug: "cafes-snacks",
    title: "Cafes & Snacks",
    description: "Tea stalls, coffee, shakes, and quick bites",
    countLabel: "Browse",
    href: `${PUBLIC_ROUTES.SHOPS}?category=cafes-snacks`,
    iconKey: "coffee",
  },
  {
    slug: "stationery-bookshops",
    title: "Stationery & Bookshops",
    description: "Notebooks, lab records, drawing supplies",
    countLabel: "Browse",
    href: `${PUBLIC_ROUTES.SHOPS}?category=stationery-bookshops`,
    iconKey: "book",
  },
  {
    slug: "printing-photocopy",
    title: "Printing & Photocopy",
    description: "Printouts, spiral binding, lamination",
    countLabel: "Browse",
    href: `${PUBLIC_ROUTES.SHOPS}?category=printing-photocopy`,
    iconKey: "printer",
  },
  {
    slug: "grocery-daily-needs",
    title: "Grocery & Daily Needs",
    description: "Hostel essentials, toiletries, snacks",
    countLabel: "Browse",
    href: `${PUBLIC_ROUTES.SHOPS}?category=grocery-daily-needs`,
    iconKey: "shopping-bag",
  },
  {
    slug: "services",
    title: "Services",
    description: "Laundry, cycle repair, tailoring, banking",
    countLabel: "Explore",
    href: PUBLIC_ROUTES.SERVICES,
    iconKey: "wrench",
  },
  {
    slug: "sports-recreation",
    title: "Sports & Recreation",
    description: "Courts, grounds, gym, and activity zones",
    countLabel: "Explore",
    href: `${PUBLIC_ROUTES.FACILITIES}?category=sports-recreation`,
    iconKey: "dumbbell",
  },
  {
    slug: "other-facilities",
    title: "Other Facilities",
    description: "Study spaces, auditoriums, campus utilities",
    countLabel: "Explore",
    href: PUBLIC_ROUTES.FACILITIES,
    iconKey: "building",
  },
];

export interface SampleLivePreviewItem {
  id: string;
  label: string;
  shopName: string;
  area: string;
  status: OpeningStatus;
  note: string;
  updatedLabel: string;
}

export const SAMPLE_CAMPUS_LIVE_ITEMS: SampleLivePreviewItem[] = [
  {
    id: "live-open",
    label: "Currently Open",
    shopName: "Sample Campus Eatery",
    area: "Central Campus Zone (Sample)",
    status: "open",
    note: "Serving regular breakfast and snacks menu",
    updatedLabel: "Sample · 5m ago",
  },
  {
    id: "live-unavailable",
    label: "Temporarily Unavailable",
    shopName: "Sample Print & Binding Desk",
    area: "Academic Area (Sample)",
    status: "temporarily_unavailable",
    note: "Short break — expected back in 20 minutes",
    updatedLabel: "Sample · 12m ago",
  },
  {
    id: "live-closed",
    label: "Currently Closed",
    shopName: "Sample Night Canteen",
    area: "Hostel Zone (Sample)",
    status: "closed",
    note: "Opens daily at 09:00 PM",
    updatedLabel: "Sample · 1h ago",
  },
];

export interface SampleShopItem {
  slug: string;
  name: string;
  category: string;
  description: string;
  location: string;
  hours: string;
  status: OpeningStatus;
  startingPrice: number;
  tag?: "featured" | "new";
}

export const SAMPLE_FEATURED_SHOPS: SampleShopItem[] = [
  {
    slug: "sample-campus-eatery",
    name: "Sample Campus Eatery",
    category: "Restaurants & Food",
    description:
      "Illustrative sample listing showing how everyday meals, snack menus, and verified timings will appear.",
    location: "Central Campus Area (Sample)",
    hours: "08:00 AM – 10:00 PM",
    status: "open",
    startingPrice: 35,
    tag: "featured",
  },
  {
    slug: "sample-print-stationery-hub",
    name: "Sample Print & Stationery Hub",
    category: "Printing & Photocopy",
    description:
      "Illustrative sample listing for document printing, project binding, and academic stationery items.",
    location: "Academic Block Vicinity (Sample)",
    hours: "09:00 AM – 08:30 PM",
    status: "temporarily_unavailable",
    startingPrice: 2,
    tag: "new",
  },
  {
    slug: "sample-evening-cafe",
    name: "Sample Evening Cafe",
    category: "Cafes & Snacks",
    description:
      "Illustrative sample listing for coffee, tea, sandwiches, and quick evening refreshments between classes.",
    location: "Hostel Zone Walkway (Sample)",
    hours: "04:00 PM – 11:30 PM",
    status: "closed",
    startingPrice: 20,
  },
];

export interface SampleServiceItem {
  id: string;
  name: string;
  category: string;
  location: string;
  hours: string;
  status: OpeningStatus;
  description: string;
  iconKey: "printer" | "shirt" | "wrench" | "life-buoy";
}

export const SAMPLE_CAMPUS_SERVICES: SampleServiceItem[] = [
  {
    id: "service-printing",
    name: "Sample Printing & Photocopy",
    category: "Document Services",
    location: "Academic Zone (Sample)",
    hours: "09:00 AM – 08:00 PM",
    status: "open",
    description:
      "Illustrative example for black-and-white/colour printing, scanning, and thesis binding.",
    iconKey: "printer",
  },
  {
    id: "service-laundry",
    name: "Sample Campus Laundry",
    category: "Daily Services",
    location: "Hostel Area (Sample)",
    hours: "08:30 AM – 07:30 PM",
    status: "open",
    description:
      "Illustrative example for wash, press, and scheduled hostel drop-off services.",
    iconKey: "shirt",
  },
  {
    id: "service-repair",
    name: "Sample Cycle & Gadget Repair",
    category: "Repair Services",
    location: "Campus Market Area (Sample)",
    hours: "10:00 AM – 07:00 PM",
    status: "temporarily_unavailable",
    description:
      "Illustrative example for bicycle maintenance, charger repairs, and quick fixes.",
    iconKey: "wrench",
  },
  {
    id: "service-student-help",
    name: "Sample Student Utility Desk",
    category: "Student Services",
    location: "Central Campus (Sample)",
    hours: "09:30 AM – 05:30 PM",
    status: "closed",
    description:
      "Illustrative example for courier pickup points, banking/ATM info, and general utilities.",
    iconKey: "life-buoy",
  },
];

export interface SampleAnnouncementItem {
  id: string;
  title: string;
  summary: string;
  source: string;
  scope: "official" | "shop";
  publishedAt: string;
}

export const SAMPLE_ANNOUNCEMENTS: SampleAnnouncementItem[] = [
  {
    id: "ann-1",
    title: "Sample Notice: Exam-Week Extended Timings Format",
    summary:
      "Illustrative preview of how important campus-wide schedule changes or facility notices will be highlighted.",
    source: "Sample Campus Notice",
    scope: "official",
    publishedAt: "Sample · Today",
  },
  {
    id: "ann-2",
    title: "Sample Shop Update: Seasonal Menu Addition",
    summary:
      "Illustrative preview of shopkeeper-published updates for fresh items, special combos, or daily availability.",
    source: "Sample Campus Eatery",
    scope: "shop",
    publishedAt: "Sample · 2h ago",
  },
  {
    id: "ann-3",
    title: "Sample Temporary Closure Alert",
    summary:
      "Illustrative preview showing how short maintenance breaks or holiday closures will warn students before walking over.",
    source: "Sample Print & Stationery Hub",
    scope: "shop",
    publishedAt: "Sample · Yesterday",
  },
];

export interface SampleEventItem {
  id: string;
  title: string;
  month: string;
  day: string;
  time: string;
  venue: string;
  organizer: string;
  category: string;
}

export const SAMPLE_EVENTS: SampleEventItem[] = [
  {
    id: "evt-1",
    title: "Sample Technical Workshop & Project Showcase",
    month: "JAN",
    day: "18",
    time: "05:30 PM – 07:30 PM",
    venue: "Lecture Hall Complex (Sample)",
    organizer: "Sample Student Club",
    category: "Sample Event",
  },
  {
    id: "evt-2",
    title: "Sample Cultural Evening & Open Mic",
    month: "JAN",
    day: "24",
    time: "06:30 PM – 09:00 PM",
    venue: "Student Activity Centre (Sample)",
    organizer: "Sample Campus Society",
    category: "Sample Event",
  },
  {
    id: "evt-3",
    title: "Sample Inter-Hall Weekend Sports Fixture",
    month: "FEB",
    day: "02",
    time: "07:00 AM – 10:30 AM",
    venue: "Main Sports Ground (Sample)",
    organizer: "Sample Sports Group",
    category: "Sample Event",
  },
];

export const HERO_QUICK_SEARCH_TERMS = [
  "Night canteen",
  "Printing",
  "Coffee",
  "Stationery",
  "Laundry",
] as const;
