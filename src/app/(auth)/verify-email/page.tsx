import { AuthForm } from "@/features/auth/components/auth-form";
export const metadata = { title: "Verify email | NITR Campus Connect", robots: { index: false } };
export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  return <AuthForm mode="verify" initialMessage={params.error ? "The confirmation link is missing, invalid or expired. Request another below." : ""} />;
}
