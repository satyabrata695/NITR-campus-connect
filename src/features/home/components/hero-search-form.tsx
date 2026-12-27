"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PUBLIC_ROUTES } from "@/config/routes";
import { cn } from "@/lib/utils";

const QUICK_SEARCH_TERMS = [
  "Night canteen",
  "Printing",
  "Coffee",
  "Stationery",
  "Laundry",
] as const;

interface HeroSearchFormProps {
  /** Styles search bar and quick-search pills for the caramel liquid hero band. */
  onCaramelCanvas?: boolean;
}

export function HeroSearchForm({
  onCaramelCanvas = false,
}: HeroSearchFormProps) {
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
        className={cn(
          "flex flex-col gap-2 rounded-2xl border bg-card p-2 text-card-foreground shadow-lg transition-all duration-200 focus-within:ring-2 focus-within:ring-[#E6AE60] sm:flex-row sm:items-center sm:rounded-full sm:pl-3",
          onCaramelCanvas
            ? "border-[#E6AE60]/40 shadow-[0_18px_40px_-14px_rgb(20_10_4/0.55)]"
            : "border-border shadow-sm"
        )}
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
            className="h-11 border-0 bg-transparent pl-9 text-foreground shadow-none placeholder:text-muted-foreground focus-visible:outline-none"
          />
        </div>
        <Button
          type="submit"
          size="lg"
          className="w-full shrink-0 rounded-xl bg-[#2C190E] px-6 text-[#FFFCF5] hover:bg-[#3E2415] sm:w-auto sm:rounded-full dark:bg-[#E6AE60] dark:text-[#20140E] dark:hover:bg-[#EFC07C]"
        >
          Search Campus
        </Button>
      </form>

      <div
        className={cn(
          "flex flex-wrap items-center gap-1.5 text-xs",
          onCaramelCanvas ? "text-[#F3E9D7]/85" : "text-muted-foreground"
        )}
      >
        <span className="mr-1 font-medium">Popular searches:</span>
        {QUICK_SEARCH_TERMS.map((term) => (
          <button
            key={term}
            type="button"
            onClick={() => navigateWithQuery(term)}
            className={cn(
              "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-all duration-200 hover:-translate-y-[1px]",
              onCaramelCanvas
                ? "border-[#F3E9D7]/28 bg-[#2C190E]/28 text-[#FFFCF5] hover:border-[#E6AE60] hover:bg-[#2C190E]/48"
                : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-secondary"
            )}
          >
            {term}
          </button>
        ))}
      </div>
    </div>
  );
}
