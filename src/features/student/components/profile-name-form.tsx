"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateProfileName } from "../actions";
import { PROFILE_NAME_MAX_LENGTH, profileNameSchema } from "../lib/validation";

interface ProfileNameFormProps {
  initialFullName: string;
}

export function ProfileNameForm({ initialFullName }: ProfileNameFormProps) {
  const router = useRouter();
  const [value, setValue] = React.useState(initialFullName);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const locked = React.useRef(false);

  React.useEffect(() => {
    setValue(initialFullName);
  }, [initialFullName]);

  const trimmed = value.trim();
  const isUnchanged = trimmed === initialFullName.trim();

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;

    const parsed = profileNameSchema.safeParse(value);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid full name.");
      setNotice("");
      return;
    }

    locked.current = true;
    setBusy(true);
    setError("");
    setNotice("");

    try {
      const formData = new FormData();
      formData.set("fullName", parsed.data);
      const result = await updateProfileName(formData);
      if (!result.ok) {
        const message =
          result.error ?? "We could not save your name right now.";
        setError(message);
        toast.error(message);
        return;
      }

      setValue(result.fullName ?? parsed.data);
      setNotice("Your name has been updated.");
      toast.success("Profile name updated.");
      router.refresh();
    } catch {
      const message = "Unable to connect. Please try again shortly.";
      setError(message);
      toast.error(message);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" aria-busy={busy}>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="account-full-name">Full name</Label>
          <span className="font-mono text-xs text-muted-foreground">
            {value.length}/{PROFILE_NAME_MAX_LENGTH}
          </span>
        </div>
        <Input
          id="account-full-name"
          name="fullName"
          type="text"
          autoComplete="name"
          maxLength={PROFILE_NAME_MAX_LENGTH}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError("");
            if (notice) setNotice("");
          }}
          disabled={busy}
          required
          aria-describedby="account-full-name-help"
        />
        <p id="account-full-name-help" className="text-xs text-muted-foreground">
          This name is displayed on your account page and in the navigation bar.
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive-border bg-destructive-subtle/60 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-md border border-success-border bg-success-subtle/60 px-3 py-2 text-sm text-success"
        >
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy || isUnchanged}>
          {busy && (
            <LoaderCircle
              className="h-4 w-4 animate-spin"
              aria-hidden="true"
            />
          )}
          <span>{busy ? "Saving…" : "Save changes"}</span>
        </Button>
      </div>
    </form>
  );
}
