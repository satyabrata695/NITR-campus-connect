"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PUBLIC_ROUTES } from "@/config/routes";

const QUICK_SEARCH_TERMS = [
  "Night canteen",
  "Printing",
  "Coffee",
  "Stationery",
  "Laundry",
] as const;

export function HeroSearchForm() {
  const router = useRouter();
  const [query, setQuery] = React.useState("");

  const navigateWithQuery = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) {
      router.push(PUBLIC_ROUTES.SHOPS);
      return;
    }
    router.push(`${PUBLIC_ROUTES.SHOPS}?q=${encodeURIComponent(trimmed)}`);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    navigateWithQuery(query);
  };

  return (
    <div className="space-y-3">
      <form
        onSubmit={handleSubmit}
        role="search"
        aria-label="Search campus shops and services"
        className="flex flex-col gap-2 rounded-xl border border-border bg-card p-2 shadow-sm sm:flex-row sm:items-center"
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search shops, food, printing, or campus services..."
            aria-label="Search shops, food, printing, or campus services"
            className="h-11 border-0 bg-transparent pl-9 shadow-none focus-visible:outline-none"
          />
        </div>
        <Button type="submit" size="lg" className="w-full sm:w-auto">
          Search Campus
        </Button>
      </form>

      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <span className="mr-1 font-medium">Try:</span>
        {QUICK_SEARCH_TERMS.map((term) => (
          <button
            key={term}
            type="button"
            onClick={() => navigateWithQuery(term)}
            className="cursor-pointer rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-secondary"
          >
            {term}
          </button>
        ))}
      </div>
    </div>
  );
}
