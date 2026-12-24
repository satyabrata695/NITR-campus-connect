import Link from "next/link";
import { AuthForm } from "@/features/auth/components/auth-form";
import { AUTH_ROUTES } from "@/config/routes";
import { redirectIfAuthenticated } from "@/features/auth/lib/server";
import { safeAuthDestination } from "@/features/auth/lib/validation";

export const metadata = { title: "Sign in | NITR Campus Connect" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; notice?: string; error?: string }> }) {
  const params = await searchParams;
  await redirectIfAuthenticated(params.next);
  return <AuthForm mode="login" next={safeAuthDestination(params.next)} initialMessage={params.error ? "Your sign-in link could not be verified. Please sign in or request another link." : params.notice === "password_updated" ? "Your password has been updated. Sign in with your new password." : params.notice === "confirmation_return" ? "If your email was confirmed, sign in to continue. If not, request another confirmation email." : ""} footer={<p>New here? <Link className="font-medium text-primary underline-offset-4 hover:underline" href={AUTH_ROUTES.REGISTER}>Create an account</Link></p>} />;
}
