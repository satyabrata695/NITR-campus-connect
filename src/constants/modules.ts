import type { AppRole } from "@/types/roles";
import { APP_ROLES } from "@/types/roles";

export const ROLE_LABELS: Record<AppRole, string> = {
  [APP_ROLES.VISITOR]: "Visitor",
  [APP_ROLES.STUDENT]: "Student",
  [APP_ROLES.SHOPKEEPER]: "Shopkeeper",
  [APP_ROLES.ADMIN]: "Administrator",
  [APP_ROLES.CONTRIBUTOR]: "Service/Event Contributor",
};

/**
 * Planned application modules used for navigation, feature flags, and module boundaries.
 */
export const APP_MODULES = [
  "public-homepage",
  "shop-directory",
  "shop-details",
  "search-discovery",
  "campus-map",
  "campus-live",
  "student-accounts",
  "shopkeeper-portal",
  "admin-dashboard",
  "services-facilities",
  "events-announcements",
  "student-community",
  "notifications",
  "food-ordering",
] as const;

export type AppModule = (typeof APP_MODULES)[number];
