export const APP_ROLES = {
  VISITOR: "visitor",
  STUDENT: "student",
  SHOPKEEPER: "shopkeeper",
  ADMIN: "admin",
  CONTRIBUTOR: "contributor",
} as const;

export type AppRole = (typeof APP_ROLES)[keyof typeof APP_ROLES];

/**
 * Persisted roles stored in user profiles / RBAC tables.
 * `visitor` represents an unauthenticated user and is never persisted.
 */
export type AuthenticatedRole = Exclude<AppRole, typeof APP_ROLES.VISITOR>;
