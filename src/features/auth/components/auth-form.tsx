"use client";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { submitAuth } from "../actions";
import { emailSchema, loginSchema, passwordPairSchema, registrationSchema } from "../lib/validation";

type Mode = "login" | "register" | "forgot" | "reset" | "verify";
const copy = {
  login: ["Welcome back", "Sign in to your campus account.", "Sign in"],
  register: [
    "Your Campus, One Account.",
    "Create an account to personalize your Campus Connect experience and access upcoming campus community features.",
    "Create account",
  ],
  forgot: ["Forgot your password?", "We’ll email you a recovery link.", "Send reset link"],
  reset: ["Choose a new password", "Your recovery link is verified when you submit.", "Update password"],
  verify: [
    "Check your email",
    "We’ve sent a confirmation link to verify your address. Check your inbox and spam folder, or request a new link below.",
    "Resend confirmation",
  ],
} as const;

function PasswordField({ name, label, existing = false }: { name: string; label: string; existing?: boolean }) {
  const [visible, setVisible] = useState(false);
  return <div className="space-y-2"><Label htmlFor={name}>{label}</Label><div className="relative"><Input id={name} name={name} type={visible ? "text" : "password"} autoComplete={existing ? "current-password" : "new-password"} minLength={existing ? 1 : 8} maxLength={128} required className="pr-12" aria-describedby={existing ? undefined : "password-help"} /><button className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-ring" type="button" aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></div></div>;
}

export function AuthForm({ mode, footer, next = "/account", tokenHash = "", recoverySession = false, initialMessage = "" }: { mode: Mode; footer?: ReactNode; next?: string; tokenHash?: string; recoverySession?: boolean; initialMessage?: string }) {
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(initialMessage);
  const [cooldown, setCooldown] = useState(0);
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error) alert.current?.focus(); }, [error]);
  useEffect(() => { if (!cooldown) return; const timer = setTimeout(() => setCooldown(cooldown - 1), 1000); return () => clearTimeout(timer); }, [cooldown]);
  const [title, description, submitLabel] = copy[mode];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current || cooldown) return;
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(form);
    const checked = mode === "register" ? registrationSchema.safeParse(values) : mode === "login" ? loginSchema.safeParse(values) : mode === "reset" ? passwordPairSchema.safeParse(values) : emailSchema.safeParse(form.get("email"));
    if (!checked.success) { setError(checked.error.issues[0]?.message ?? "Check the form fields."); return; }
    locked.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const result = await submitAuth(mode, form);
      if (result.destination) { window.location.assign(result.destination); return; }
      if (result.error) setError(result.error);
      if (result.message) setNotice(result.message);
      if ((mode === "verify" || mode === "forgot") && result.message) setCooldown(60);
    } catch { setError("Unable to connect. Please try again shortly."); }
    finally { locked.current = false; setBusy(false); }
  }
  return <Card className="w-full max-w-md shadow-sm"><CardHeader className="gap-3"><Link href="/" className="text-sm text-primary underline">Back to campus directory</Link><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">NITR Campus Connect</p><h1 className="font-heading text-2xl font-semibold">{title}</h1><p className="text-sm text-muted-foreground">{description}</p></CardHeader><CardContent>
    <form className="space-y-4" onSubmit={submit} aria-busy={busy}><input type="hidden" name="next" value={next} />{mode === "reset" && <input type="hidden" name="token_hash" value={tokenHash} />}
    <fieldset disabled={busy || (mode === "reset" && !tokenHash && !recoverySession)} className="space-y-4">
      {mode === "register" && <div className="space-y-2"><Label htmlFor="fullName">Full name</Label><Input id="fullName" name="fullName" autoComplete="name" maxLength={120} required placeholder="Enter your full name" /></div>}
      {mode !== "reset" && (
        <div className="space-y-2">
          <Label htmlFor="email">Email address</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
            aria-describedby={mode === "register" ? "email-help" : undefined}
          />
          {mode === "register" && (
            <p id="email-help" className="text-xs text-muted-foreground">
              Any valid email works. If you are an NIT Rourkela student, using your institutional email is encouraged.
            </p>
          )}
        </div>
      )}
      {["login", "register", "reset"].includes(mode) && <PasswordField name="password" label={mode === "reset" ? "New password" : "Password"} existing={mode === "login"} />}
      {(mode === "register" || mode === "reset") && <><PasswordField name="confirmPassword" label="Confirm password" /><p id="password-help" className="text-xs text-muted-foreground">Use 8–128 characters. A long, unique password is best.</p></>}
      {mode === "login" && <Link className="block text-right text-sm text-primary underline" href="/forgot-password">Forgot password?</Link>}
      <Button className="w-full" type="submit" disabled={busy || cooldown > 0}>{busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}{busy ? "Please wait…" : cooldown ? `Try again in ${cooldown}s` : submitLabel}</Button>
    </fieldset>
    {error && <p ref={alert} tabIndex={-1} role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-md border border-border bg-muted p-3 text-sm">{notice}</p>}
    {mode === "reset" && !tokenHash && !recoverySession && <p role="alert" className="text-sm text-destructive">This recovery link is missing or invalid.</p>}
    </form>
    {(mode === "login" || mode === "verify") && (
      <p className="mt-4 text-sm">
        <Link
          href={
            mode === "login"
              ? next !== "/account"
                ? `/verify-email?next=${encodeURIComponent(next)}`
                : "/verify-email"
              : next !== "/account"
                ? `/login?next=${encodeURIComponent(next)}`
                : "/login"
          }
          className="text-primary underline"
        >
          {mode === "login" ? "Resend confirmation email" : "Return to sign in"}
        </Link>
      </p>
    )}
    {mode === "reset" && <p className="mt-4 text-sm"><Link href="/forgot-password" className="text-primary underline">Request a new recovery link</Link></p>}
    {footer && <div className="mt-5 border-t border-border pt-4 text-center text-sm text-muted-foreground">{footer}</div>}
  </CardContent></Card>;
}
