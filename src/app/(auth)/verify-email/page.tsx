import { AuthForm } from "@/features/auth/components/auth-form";

export const metadata = { title: "Verify email | NITR Campus Connect", robots: { index: false } };

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const initialMessage = params.error
    ? "The confirmation link is missing, invalid, or expired. Enter your email below to request a new confirmation link."
    : "";
  return <AuthForm mode="verify" initialMessage={initialMessage} />;
}
