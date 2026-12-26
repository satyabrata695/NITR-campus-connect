import { z } from "zod";
import type { AccountStatus, Role } from "@/features/authorization/permissions";

export const PROFILE_NAME_MAX_LENGTH = 120;

export const profileNameSchema = z
  .string()
  .trim()
  .min(1, "Enter your full name.")
  .max(
    PROFILE_NAME_MAX_LENGTH,
    `Use no more than ${PROFILE_NAME_MAX_LENGTH} characters.`
  );

const ROLE_LABELS: Record<Role, string> = {
  student: "Campus Member",
  contributor: "Campus Contributor",
  shopkeeper: "Shopkeeper",
  admin: "Administrator",
};

/**
 * Returns a user-facing account type label.
 * Deliberately avoids presenting the default `student` database role as a
 * verified NIT Rourkela student.
 */
export function getFriendlyRoleLabel(role: Role): string {
  return ROLE_LABELS[role] ?? "Campus Member";
}

export function getFriendlyAccountStatus(status: AccountStatus): {
  label: string;
  variant: "success" | "warning" | "destructive";
} {
  if (status === "active") return { label: "Active", variant: "success" };
  if (status === "suspended") return { label: "Suspended", variant: "warning" };
  return { label: "Disabled", variant: "destructive" };
}

/** Computes 1-2 uppercase initials from a full name, falling back to email. */
export function getUserInitials(
  fullName: string | null | undefined,
  email?: string | null
): string {
  const cleaned = (fullName ?? "").trim();
  if (cleaned) {
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      const first = parts[0]?.charAt(0) ?? "";
      const last = parts[parts.length - 1]?.charAt(0) ?? "";
      return `${first}${last}`.toUpperCase() || "U";
    }
    return cleaned.slice(0, 2).toUpperCase();
  }
  const emailClean = (email ?? "").trim();
  if (emailClean) return emailClean.charAt(0).toUpperCase();
  return "U";
}
