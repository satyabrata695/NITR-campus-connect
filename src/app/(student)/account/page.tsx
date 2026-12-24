import Link from "next/link";
import { requireUser } from "@/features/auth/lib/server";
import { LogoutButton } from "@/features/auth/components/logout-button";
import { PageContainer } from "@/components/layout/page-container";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { serverEnv } from "@/lib/env.server";
import { requireActiveAccount } from "@/features/authorization/server";
export const dynamic = "force-dynamic";
export const metadata = { title: "Your account | NITR Campus Connect", robots: { index: false } };
export default async function AccountPage({ searchParams }: { searchParams: Promise<{ verified?: string }> }) {
  const user = await requireUser();
  if (serverEnv.AUTHORIZATION_CONTEXT_READY === "true") await requireActiveAccount();
  const params = await searchParams;
  const name = typeof user.user_metadata.full_name === "string" ? user.user_metadata.full_name.trim().slice(0, 120) : "";
  return <PageContainer size="sm" spacing="lg"><Card><CardHeader><h1 className="font-heading text-2xl font-semibold">Your account</h1><p className="text-muted-foreground">Welcome{name ? `, ${name}` : ""}.</p></CardHeader><CardContent className="space-y-5">
    {params.verified === "1" && user.email_confirmed_at && <p role="status" className="rounded-md bg-secondary p-3">Your email is confirmed.</p>}
    <dl className="space-y-4"><div><dt className="text-sm text-muted-foreground">Email</dt><dd className="break-all">{user.email}</dd></div><div><dt className="text-sm text-muted-foreground">Email verification</dt><dd>{user.email_confirmed_at ? "Verified" : "Not verified"}</dd></div></dl>
    {!user.email_confirmed_at && <Link href="/verify-email" className="block text-primary underline">Verify your email</Link>}
    <div className="flex flex-wrap items-center gap-4"><LogoutButton /><Link href="/" className="text-sm text-primary underline">Back to campus directory</Link></div>
  </CardContent></Card></PageContainer>;
}
