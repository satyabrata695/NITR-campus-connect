"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabasePublicConfigStatus } from "@/lib/env";
import { serverEnv } from "@/lib/env.server";
import { appOrigin } from "./lib/server";
import { authErrorMessage, emailSchema, loginSchema, passwordPairSchema, registrationSchema, safeAuthDestination } from "./lib/validation";

export type AuthResult = { error?: string; message?: string; destination?: string; resend?: boolean };

export async function submitAuth(mode: string, form: FormData): Promise<AuthResult> {
  if (!getSupabasePublicConfigStatus().isReady) return { error: "Account access is currently unavailable. Please try again later." };
  const values = Object.fromEntries(form);
  try {
    const supabase = await createSupabaseServerClient();
    const origin = appOrigin();
    if (mode === "login") {
      const parsed = loginSchema.safeParse(values);
      if (!parsed.success) return { error: parsed.error.issues[0]?.message };
      const { error } = await supabase.auth.signInWithPassword(parsed.data);
      if (error) return { error: authErrorMessage(error), resend: error.code === "email_not_confirmed" };
      revalidatePath("/", "layout");
      return { destination: safeAuthDestination(form.get("next")) };
    }
    if (mode === "register") {
      if (serverEnv.AUTH_PROFILE_PROVISIONING_READY !== "true") return { error: "Registration is not available yet. Please check back soon." };
      const parsed = registrationSchema.safeParse(values);
      if (!parsed.success) return { error: parsed.error.issues[0]?.message };
      const { email, password, fullName } = parsed.data;
      const safeNext = safeAuthDestination(form.get("next"));
      const { error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName }, emailRedirectTo: `${origin}/auth/confirm` } });
      if (error && error.code !== "user_already_exists" && error.code !== "email_exists") return { error: authErrorMessage(error) };
      if (safeNext !== "/account") {
        (await cookies()).set("nitr_auth_next", safeNext, { httpOnly: true, sameSite: "lax", secure: origin.startsWith("https:"), path: "/", maxAge: 3600 });
        return { destination: `/verify-email?next=${encodeURIComponent(safeNext)}` };
      }
      return { destination: "/verify-email" };
    }
    if (mode === "forgot" || mode === "verify") {
      const parsed = emailSchema.safeParse(form.get("email"));
      if (!parsed.success) return { error: "Enter a valid email address." };
      if (mode === "forgot") (await cookies()).set("nitr_recovery_requested", "1", { httpOnly: true, sameSite: "lax", secure: origin.startsWith("https:"), path: "/", maxAge: 900 });
      const { error } = mode === "forgot"
        ? await supabase.auth.resetPasswordForEmail(parsed.data, { redirectTo: `${origin}/reset-password` })
        : await supabase.auth.resend({ type: "signup", email: parsed.data, options: { emailRedirectTo: `${origin}/auth/confirm` } });
      if (error && error.status === 429) return { error: authErrorMessage(error) };
      if (error && error.status !== 400 && error.status !== 422) return { error: authErrorMessage(error) };
      return { message: "If this address is eligible, an email is on its way. Check your inbox and spam folder." };
    }
    if (mode === "reset") {
      const parsed = passwordPairSchema.safeParse(values);
      if (!parsed.success) return { error: parsed.error.issues[0]?.message };
      const cookieStore = await cookies();
      const token = form.get("token_hash");
      if (typeof token === "string" && /^[a-f0-9]{32,256}$/i.test(token)) {
        const { data, error: recoveryError } = await supabase.auth.verifyOtp({ token_hash: token, type: "recovery" });
        if (recoveryError || !data.user || !data.session) return { error: "This recovery link is invalid or expired. Request a new reset email." };
      } else if (cookieStore.get("nitr_recovery_session")?.value === "1") {
        const { data, error: sessionError } = await supabase.auth.getUser();
        if (sessionError || !data.user) return { error: "This recovery session has expired. Request a new reset email." };
      } else return { error: "This recovery link is invalid. Request a new password reset email." };
      cookieStore.delete("nitr_recovery_session");
      cookieStore.delete("nitr_recovery_requested");
      const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
      if (error) return { error: `${authErrorMessage(error)} Request a new reset link before retrying.` };
      const { error: logoutError } = await supabase.auth.signOut({ scope: "global" });
      revalidatePath("/", "layout");
      if (logoutError) return { message: "Password updated. We couldn’t sign out every session; use the account page to sign out of this device." };
      return { destination: "/login?notice=password_updated" };
    }
    return { error: "Unsupported request." };
  } catch { return { error: "Unable to connect. Please try again shortly." }; }
}

export async function logout(): Promise<AuthResult> {
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) return { error: "Unable to sign out. Please try again." };
    revalidatePath("/", "layout");
    return { destination: "/" };
  } catch { return { error: "Unable to connect. Please try signing out again." }; }
}
