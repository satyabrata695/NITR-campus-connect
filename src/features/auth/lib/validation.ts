import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().max(254).email("Enter a valid email address.");
export const passwordSchema = z.string().min(8, "Use at least 8 characters.").max(128, "Use no more than 128 characters.");
export const passwordPairSchema = z.object({ password: passwordSchema, confirmPassword: z.string() }).refine(v => v.password === v.confirmPassword, { message: "Passwords must match.", path: ["confirmPassword"] });
export const registrationSchema = z.object({ email: emailSchema, fullName: z.string().trim().min(1, "Enter your name.").max(120), password: passwordSchema, confirmPassword: z.string() }).refine(v => v.password === v.confirmPassword, { message: "Passwords must match.", path: ["confirmPassword"] });
export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1, "Enter your password.").max(128) });

/** Reject encoded, protocol-relative, backslash and control-character redirects. */
export function safeAuthDestination(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || /[%\\\s\u0000-\u001f\u007f]/.test(value)) return "/account";
  const url = new URL(value, "https://internal.invalid");
  if (url.origin !== "https://internal.invalid" || url.pathname.startsWith("/auth") || ["/login", "/register", "/reset-password", "/forgot-password", "/verify-email"].includes(url.pathname)) return "/account";
  return url.pathname + url.search + url.hash;
}

export function authErrorMessage(error: { code?: string; status?: number } | null): string {
  if (error?.status === 429 || error?.code === "over_email_send_rate_limit" || error?.code === "over_request_rate_limit") return "Too many attempts. Please wait before trying again.";
  if (error?.code === "email_not_confirmed") return "Confirm your email before signing in. You can resend the confirmation below.";
  if (error?.code === "invalid_credentials") return "The email or password is incorrect.";
  if (error?.code === "weak_password") return "Choose a stronger password with at least 8 characters.";
  if (error?.code === "same_password") return "Choose a password different from your current password.";
  if (error?.code === "otp_expired") return "This link is invalid or expired. Please request a new one.";
  return "We couldn’t complete that request. Please try again shortly.";
}
