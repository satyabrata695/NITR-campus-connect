/**
 * Centralized route definitions for NITR Campus Connect.
 * Keeps navigation, redirects, and route guards consistent across modules.
 */

export const PUBLIC_ROUTES = {
  HOME: "/",
  SHOPS: "/shops",
  SHOP_DETAIL: (slug: string) => `/shops/${slug}`,
  CATEGORIES: "/categories",
  MAP: "/map",
  LIVE: "/live",
  SERVICES: "/services",
  FACILITIES: "/facilities",
  EVENTS: "/events",
  ANNOUNCEMENTS: "/announcements",
  COMMUNITY: "/community",
  CONTACT: "/contact",
} as const;

export const AUTH_ROUTES = {
  LOGIN: "/login",
  REGISTER: "/register",
  SHOPKEEPER_REQUEST: "/shopkeeper-request",
  FORGOT_PASSWORD: "/forgot-password",
  RESET_PASSWORD: "/reset-password",
} as const;

export const STUDENT_ROUTES = {
  ACCOUNT: "/account",
  FAVOURITES: "/account/favourites",
  NOTIFICATIONS: "/account/notifications",
} as const;

export const SHOPKEEPER_ROUTES = {
  DASHBOARD: "/shopkeeper",
  MY_SHOPS: "/shopkeeper/shops",
  SHOP_INFO: (shopId: string) => `/shopkeeper/shops/${shopId}/info`,
  SHOP_MENU: (shopId: string) => `/shopkeeper/shops/${shopId}/menu`,
  SHOP_PRICING: (shopId: string) => `/shopkeeper/shops/${shopId}/pricing`,
  SHOP_HOURS: (shopId: string) => `/shopkeeper/shops/${shopId}/hours`,
  SHOP_STATUS: (shopId: string) => `/shopkeeper/shops/${shopId}/status`,
  SHOP_ANNOUNCEMENTS: (shopId: string) =>
    `/shopkeeper/shops/${shopId}/announcements`,
} as const;

export const ADMIN_ROUTES = {
  DASHBOARD: "/admin",
  SHOPS: "/admin/shops",
  SHOPKEEPER_REQUESTS: "/admin/shopkeeper-requests",
  SHOPKEEPERS: "/admin/shopkeepers",
  USERS: "/admin/users",
  CATEGORIES: "/admin/categories",
  SERVICES_FACILITIES: "/admin/services-facilities",
  EVENTS_ANNOUNCEMENTS: "/admin/events-announcements",
  REPORTS: "/admin/reports",
  SETTINGS: "/admin/settings",
} as const;
