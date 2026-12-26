import { AuthForm } from "@/features/auth/components/auth-form";
import { safeAuthDestination } from "@/features/auth/lib/validation";

export const metadata = { title: "Verify email | NITR Campus Connect", robots: { index: false } };

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const params = await searchParams;
  const next = safeAuthDestination(params.next);
  const initialMessage = params.error
    ? "The confirmation link is missing, invalid, or expired. Enter your email below to request a new confirmation link."
    : "";
  return <AuthForm mode="verify" next={next} initialMessage={initialMessage} />;
}
