"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Info, LoaderCircle, MailPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { inviteShopkeeper, type InviteShopkeeperResult } from "../actions";
import {
  INVITE_NAME_MAX,
  INVITE_NOTE_MAX,
  shopkeeperInviteSchema,
} from "../lib/invitation-validation";

export function InviteShopkeeperForm() {
  const router = useRouter();
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [onboardingNote, setOnboardingNote] = React.useState("");
  const [consentConfirmed, setConsentConfirmed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [result, setResult] = React.useState<InviteShopkeeperResult | null>(
    null
  );
  const locked = React.useRef(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;

    const checked = shopkeeperInviteSchema.safeParse({
      fullName,
      email,
      onboardingNote,
      consentConfirmed,
    });
    if (!checked.success) {
      setError(
        checked.error.issues[0]?.message ?? "Check the form fields."
      );
      setResult(null);
      return;
    }

    locked.current = true;
    setBusy(true);
    setError("");
    setResult(null);

    try {
      const formData = new FormData();
      formData.set("fullName", checked.data.fullName);
      formData.set("email", checked.data.email);
      formData.set("onboardingNote", checked.data.onboardingNote);
      formData.set("consentConfirmed", "true");

      const response = await inviteShopkeeper(formData);
      if (!response.ok) {
        const msg =
          response.error ?? "We could not send the invitation right now.";
        setError(msg);
        toast.error(msg);
        return;
      }

      setResult(response);
      if (response.outcome === "existing_account") {
        toast.info("Account already exists; no duplicate invite sent.");
      } else {
        toast.success("Shopkeeper invitation sent.");
      }
      setFullName("");
      setEmail("");
      setOnboardingNote("");
      setConsentConfirmed(false);
      router.refresh();
    } catch {
      const msg = "Unable to connect. Please try again shortly.";
      setError(msg);
      toast.error(msg);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader className="space-y-1.5">
        <CardTitle className="font-heading text-xl">
          Send an account invitation
        </CardTitle>
        <CardDescription>
          The recipient will receive a secure Supabase Auth invitation email to
          confirm their address and choose their own password. Administrators
          never set or view shopkeeper passwords.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-5" aria-busy={busy}>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="invite-full-name">Shopkeeper full name</Label>
              <span className="font-mono text-xs text-muted-foreground">
                {fullName.length}/{INVITE_NAME_MAX}
              </span>
            </div>
            <Input
              id="invite-full-name"
              name="fullName"
              type="text"
              autoComplete="name"
              maxLength={INVITE_NAME_MAX}
              placeholder="e.g., Ramesh Kumar"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                if (error) setError("");
              }}
              disabled={busy}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="invite-email">Email address</Label>
            <Input
              id="invite-email"
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              placeholder="shopkeeper@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError("");
              }}
              disabled={busy}
              required
              aria-describedby="invite-email-help"
            />
            <p
              id="invite-email-help"
              className="text-xs text-muted-foreground"
            >
              Any valid email address is supported. If this email already has an
              account, no duplicate account will be created.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="invite-note">
                Internal onboarding note{" "}
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </Label>
              <span className="font-mono text-xs text-muted-foreground">
                {onboardingNote.length}/{INVITE_NOTE_MAX}
              </span>
            </div>
            <Textarea
              id="invite-note"
              name="onboardingNote"
              rows={3}
              maxLength={INVITE_NOTE_MAX}
              placeholder="Optional internal note (e.g., shop name or campus zone for Step 16 assignment). Visible only to administrators."
              value={onboardingNote}
              onChange={(e) => setOnboardingNote(e.target.value)}
              disabled={busy}
            />
          </div>

          <div className="flex items-start gap-3 rounded-lg border border-border bg-secondary/35 p-3.5">
            <input
              id="invite-consent"
              name="consentConfirmed"
              type="checkbox"
              checked={consentConfirmed}
              onChange={(e) => {
                setConsentConfirmed(e.target.checked);
                if (error) setError("");
              }}
              disabled={busy}
              className="mt-0.5 h-4 w-4 rounded border-input accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              required
            />
            <Label
              htmlFor="invite-consent"
              className="cursor-pointer text-sm leading-snug font-normal text-foreground"
            >
              I confirm that this shopkeeper has agreed to be contacted and
              invited to create a NITR Campus Connect account.
            </Label>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-md border border-destructive-border bg-destructive-subtle/60 px-3.5 py-2.5 text-sm text-destructive"
            >
              {error}
            </p>
          )}

          {result?.ok && (
            <div
              role="status"
              className={
                result.outcome === "existing_account"
                  ? "flex items-start gap-2.5 rounded-md border border-info-border bg-info-subtle/60 px-3.5 py-3 text-sm text-foreground"
                  : "flex items-start gap-2.5 rounded-md border border-success-border bg-success-subtle/60 px-3.5 py-3 text-sm text-success"
              }
            >
              {result.outcome === "existing_account" ? (
                <Info
                  className="mt-0.5 h-4 w-4 shrink-0 text-info"
                  aria-hidden="true"
                />
              ) : (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
              )}
              <div className="space-y-1">
                <p className="font-medium">
                  {result.outcome === "existing_account"
                    ? `Existing account detected (${result.recipientEmail})`
                    : `Invitation sent to ${result.recipientEmail}`}
                </p>
                <p className="text-xs opacity-90">{result.message}</p>
              </div>
            </div>
          )}

          <div className="pt-1">
            <Button type="submit" size="lg" disabled={busy}>
              {busy ? (
                <LoaderCircle
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <MailPlus className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{busy ? "Sending invitation…" : "Send invitation"}</span>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
