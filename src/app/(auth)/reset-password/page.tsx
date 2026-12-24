import { AuthForm } from "@/features/auth/components/auth-form";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export const metadata = { title: "Choose a new password | NITR Campus Connect", robots: { index: false }, referrer: "no-referrer" as const };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token_hash?: string; code?: string }> }) {
  const { token_hash, code } = await searchParams;
  if (code) redirect(`/auth/recovery?code=${encodeURIComponent(code)}`);
  const tokenHash = typeof token_hash === "string" && /^[a-f0-9]{32,256}$/i.test(token_hash) ? token_hash : "";
  const recoverySession = (await cookies()).get("nitr_recovery_session")?.value === "1";
  return <AuthForm mode="reset" tokenHash={tokenHash} recoverySession={recoverySession} />;
}
