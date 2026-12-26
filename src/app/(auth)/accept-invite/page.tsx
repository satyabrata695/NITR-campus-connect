import { cookies } from "next/headers";
import { AcceptInviteForm } from "@/features/auth/components/accept-invite-form";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Accept invitation | NITR Campus Connect",
  robots: { index: false },
  referrer: "no-referrer" as const,
};

export default async function AcceptInvitePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const hasInviteSession =
    (await cookies()).get("nitr_invite_session")?.value === "1";

  const initialError = params.error
    ? "This invitation link is invalid or has expired. Ask an administrator to send a fresh invitation."
    : "";

  return (
    <AcceptInviteForm
      initialReady={hasInviteSession && !params.error}
      initialError={initialError}
    />
  );
}
