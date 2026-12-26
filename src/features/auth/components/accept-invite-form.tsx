"use client";

import * as React from "react";
import Link from "next/link";
import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AUTH_ROUTES } from "@/config/routes";
import { completeInvitePassword } from "../invite-actions";
import { passwordPairSchema } from "../lib/validation";

interface AcceptInviteFormProps {
  initialReady: boolean;
  initialError?: string;
}

function PasswordInput({
  id,
  name,
  label,
}: {
  id: string;
  name: string;
  label: string;
}) {
  const [visible, setVisible] = React.useState(false);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete="new-password"
          minLength={8}
          maxLength={128}
          required
          className="pr-12"
          aria-describedby="invite-password-help"
        />
        <button
          type="button"
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-ring"
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-pressed={visible}
          onClick={() => setVisible((prev) => !prev)}
        >
          {visible ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}

export function AcceptInviteForm({
  initialReady,
  initialError = "",
}: AcceptInviteFormProps) {
  const [ready, setReady] = React.useState(initialReady);
  const [bootstrapping, setBootstrapping] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(initialError);
  const locked = React.useRef(false);

  // Support default GoTrue implicit hash redirects (#access_token=...&type=invite)
  // and immediately scrub tokens from the browser URL bar.
  React.useEffect(() => {
    if (ready) return;
    const rawHash = window.location.hash.replace(/^#/, "");
    if (!rawHash) return;
    const params = new URLSearchParams(rawHash);
    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");
    const type = params.get("type");
    const hashError = params.get("error");

    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search
    );

    if (hashError) {
      setError(
        "This invitation link is invalid or has expired. Ask an administrator to send a fresh invitation."
      );
      return;
    }

    if (accessToken && refreshToken && type === "invite") {
      setBootstrapping(true);
      fetch("/auth/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken, refreshToken }),
      })
        .then(async (res) => {
          if (res.ok) {
            setReady(true);
            setError("");
          } else {
            const body = (await res.json().catch(() => ({}))) as {
              error?: string;
            };
            setError(
              body.error ??
                "This invitation link is invalid or has expired."
            );
          }
        })
        .catch(() => {
          setError("Unable to verify your invitation. Please try again.");
        })
        .finally(() => setBootstrapping(false));
    }
  }, [ready]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current || !ready) return;

    const formData = new FormData(event.currentTarget);
    const checked = passwordPairSchema.safeParse({
      password: String(formData.get("password") ?? ""),
      confirmPassword: String(formData.get("confirmPassword") ?? ""),
    });
    if (!checked.success) {
      setError(
        checked.error.issues[0]?.message ?? "Check your password fields."
      );
      return;
    }

    locked.current = true;
    setBusy(true);
    setError("");

    try {
      const result = await completeInvitePassword(formData);
      if (result.destination) {
        window.location.assign(result.destination);
        return;
      }
      setError(
        result.error ?? "We could not finish setting up your account."
      );
    } catch {
      setError("Unable to connect. Please try again shortly.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <Card className="w-full max-w-md shadow-sm">
      <CardHeader className="gap-3">
        <Link href="/" className="text-sm text-primary underline">
          Back to campus directory
        </Link>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          NITR Campus Connect
        </p>
        <h1 className="font-heading text-2xl font-semibold">
          Complete your account setup
        </h1>
        <p className="text-sm text-muted-foreground">
          Choose a password for your Campus Connect account. Shop management
          access will be enabled separately after administrator verification and
          assignment.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {bootstrapping ? (
          <div
            role="status"
            className="flex items-center gap-2 rounded-md border border-border bg-secondary/40 p-3 text-sm text-muted-foreground"
          >
            <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Verifying your invitation…</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" aria-busy={busy}>
            <fieldset disabled={busy || !ready} className="space-y-4">
              <PasswordInput
                id="invite-password"
                name="password"
                label="Choose password"
              />
              <PasswordInput
                id="invite-confirm-password"
                name="confirmPassword"
                label="Confirm password"
              />
              <p
                id="invite-password-help"
                className="text-xs text-muted-foreground"
              >
                Use 8–128 characters. Only you will know your password.
              </p>
              <Button className="w-full" type="submit" disabled={busy || !ready}>
                {busy && (
                  <LoaderCircle
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                )}
                <span>{busy ? "Saving password…" : "Set password & continue"}</span>
              </Button>
            </fieldset>
          </form>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-md border border-destructive-border bg-destructive-subtle/60 p-3 text-sm text-destructive"
          >
            {error}
          </p>
        )}

        {!ready && !bootstrapping && !error && (
          <p
            role="alert"
            className="rounded-md border border-warning-border bg-warning-subtle/60 p-3 text-sm text-warning"
          >
            Open the invitation link from your email to set your password. If
            your link has expired, ask an administrator for a new invitation.
          </p>
        )}

        <div className="border-t border-border pt-4 text-center text-sm text-muted-foreground">
          Already set your password?{" "}
          <Link
            href={AUTH_ROUTES.LOGIN}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
