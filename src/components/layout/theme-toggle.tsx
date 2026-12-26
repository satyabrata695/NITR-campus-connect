"use client";

import * as React from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

const STORAGE_KEY = "nitr-cc-theme";
const THEME_EVENT = "nitr-cc-theme-change";

/**
 * Lightweight client theme toggle switching the `.dark` class on <html>
 * using the existing Tailwind v4 `@custom-variant dark` design tokens.
 * Synchronizes state across multiple mounted instances (desktop + mobile headers).
 */
export function ThemeToggle() {
  const [dark, setDark] = React.useState(false);

  React.useEffect(() => {
    const syncFromDomOrPrefs = () => {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        const isDark =
          saved === "dark" ||
          (saved !== "light" &&
            window.matchMedia("(prefers-color-scheme: dark)").matches);
        document.documentElement.classList.toggle("dark", isDark);
        setDark(isDark);
      } catch {
        // ignore storage access issues
      }
    };

    const onThemeEvent = (ev: Event) => {
      const next = (ev as CustomEvent<boolean>).detail;
      if (typeof next === "boolean") setDark(next);
    };

    syncFromDomOrPrefs();
    window.addEventListener(THEME_EVENT, onThemeEvent);
    return () => window.removeEventListener(THEME_EVENT, onThemeEvent);
  }, []);

  function toggle() {
    const next = !document.documentElement.classList.contains("dark");
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "dark" : "light");
    } catch {
      // ignore
    }
    window.dispatchEvent(new CustomEvent<boolean>(THEME_EVENT, { detail: next }));
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="h-9 w-9 shrink-0"
      onClick={toggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={dark}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
    >
      {dark ? (
        <Sun className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4" aria-hidden="true" />
      )}
    </Button>
  );
}
