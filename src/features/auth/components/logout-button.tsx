"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { logout } from "../actions";
export function LogoutButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <div><Button size="sm" variant="outline" disabled={busy} onClick={async () => {
    setBusy(true); setError("");
    try { const result = await logout(); if (result.destination) window.location.assign(result.destination); else setError(result.error ?? "Unable to sign out."); }
    catch { setError("Unable to connect. Please try again."); }
    finally { setBusy(false); }
  }}>{busy ? "Signing out…" : "Sign out"}</Button>{error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}</div>;
}
