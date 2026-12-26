import { cookies } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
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
  const markerUserId =
    (await cookies()).get("nitr_invite_session")?.value ?? "";

  let verifiedReady = false;
  if (markerUserId && !params.error) {
    try {
      const client = await createSupabaseServerClient();
      const { data: userData } = await client.auth.getUser();
      const user = userData?.user;
      if (user && user.invited_at && user.id === markerUserId) {
        const { data: hasInvite } = await client.rpc(
          "has_active_shopkeeper_invitation" as never
        );
        verifiedReady = hasInvite === true;
      }
    } catch {
      verifiedReady = false;
    }
  }

  const initialError = params.error
    ? "This invitation link is invalid or has expired. Ask an administrator to send a fresh invitation."
    : "";

  return (
    <AcceptInviteForm
      initialReady={verifiedReady}
      initialError={initialError}
    />
  );
}
