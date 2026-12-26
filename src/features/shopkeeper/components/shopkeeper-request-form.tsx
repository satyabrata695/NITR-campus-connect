"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  LoaderCircle,
  MapPin,
  PlusCircle,
  Search,
  Store,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import { PUBLIC_ROUTES } from "@/config/routes";
import { cn } from "@/lib/utils";
import { submitShopkeeperRequest } from "../actions";
import type { DiscoverableShopOption } from "../lib/requests-server";
import {
  PROPOSED_SHOP_NAME_MAX,
  REQUEST_MESSAGE_MAX,
  REQUEST_MESSAGE_MIN,
  SHOPKEEPER_RELATIONSHIPS,
  shopkeeperRequestInputSchema,
  type RequestType,
} from "../lib/validation";

interface ShopkeeperRequestFormProps {
  shops: DiscoverableShopOption[];
  shopsLoadError?: string;
  requesterName: string;
  requesterEmail: string;
}

export function ShopkeeperRequestForm({
  shops,
  shopsLoadError,
  requesterName,
  requesterEmail,
}: ShopkeeperRequestFormProps) {
  const router = useRouter();
  const hasListedShops = shops.length > 0;
  const [requestType, setRequestType] = React.useState<RequestType>(
    hasListedShops ? "existing" : "new"
  );
  const [shopSearch, setShopSearch] = React.useState("");
  const [selectedShopId, setSelectedShopId] = React.useState("");
  const [proposedShopName, setProposedShopName] = React.useState("");
  const [relationship, setRelationship] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [duplicateError, setDuplicateError] = React.useState(false);
  const [submitted, setSubmitted] = React.useState<{
    targetName: string;
    requestType: RequestType;
  } | null>(null);
  const locked = React.useRef(false);

  const filteredShops = React.useMemo(() => {
    const query = shopSearch.trim().toLowerCase();
    if (!query) return shops;
    return shops.filter((shop) => {
      const haystack = [shop.name, shop.categoryName ?? "", shop.locationLabel ?? ""]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [shops, shopSearch]);

  const selectedShop = React.useMemo(
    () => shops.find((shop) => shop.id === selectedShopId) ?? null,
    [shops, selectedShopId]
  );

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;

    const payload = {
      requestType,
      shopId: requestType === "existing" ? selectedShopId : "",
      proposedShopName: requestType === "new" ? proposedShopName : "",
      relationship,
      message,
    };

    const checked = shopkeeperRequestInputSchema.safeParse(payload);
    if (!checked.success) {
      setError(
        checked.error.issues[0]?.message ??
          "Check the form fields and try again."
      );
      setDuplicateError(false);
      return;
    }

    locked.current = true;
    setBusy(true);
    setError("");
    setDuplicateError(false);

    try {
      const formData = new FormData();
      formData.set("requestType", checked.data.requestType);
      formData.set("shopId", checked.data.shopId);
      formData.set("proposedShopName", checked.data.proposedShopName);
      formData.set("relationship", checked.data.relationship);
      formData.set("message", checked.data.message);

      const result = await submitShopkeeperRequest(formData);
      if (!result.ok) {
        const msg =
          result.error ??
          "We could not submit your shopkeeper request right now.";
        setError(msg);
        setDuplicateError(Boolean(result.duplicate));
        toast.error(msg);
        return;
      }

      toast.success("Shopkeeper application submitted.");
      setSubmitted({
        targetName: result.targetName ?? "Campus shop",
        requestType: result.requestType ?? checked.data.requestType,
      });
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

  function resetForAnotherRequest() {
    setSubmitted(null);
    setSelectedShopId("");
    setProposedShopName("");
    setRelationship("");
    setMessage("");
    setError("");
    setDuplicateError(false);
  }

  if (submitted) {
    return (
      <Card className="border-success-border bg-card">
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-success-subtle text-success">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <Badge variant="warning">Pending review</Badge>
          </div>
          <CardTitle className="font-heading text-xl">
            Application submitted
          </CardTitle>
          <CardDescription className="text-sm text-foreground">
            Your shopkeeper application has been submitted successfully.
            Management access will become available after administrator approval
            and shop assignment.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="rounded-lg border border-border bg-secondary/40 p-4 text-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {submitted.requestType === "existing"
                ? "Requested listed shop"
                : "Proposed new shop"}
            </p>
            <p className="mt-1 font-heading text-base font-semibold text-foreground">
              {submitted.targetName}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              Your account remains a standard Campus Member until an
              administrator reviews your application and assigns your shop.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button asChild>
              <Link href="/account/shopkeeper-requests">
                <span>View submitted requests</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/account">Go to your account</Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href={PUBLIC_ROUTES.HOME}>Return to homepage</Link>
            </Button>
          </div>

          <div className="border-t border-border pt-4">
            <button
              type="button"
              onClick={resetForAnotherRequest}
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              Submit a request for another shop
            </button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="space-y-1.5">
        <CardTitle className="font-heading text-xl">
          Submit a shopkeeper access request
        </CardTitle>
        <CardDescription>
          Submitting as{" "}
          <span className="font-medium text-foreground">{requesterName}</span> (
          <span className="break-all">{requesterEmail}</span>). We do not ask
          for bank details, Aadhaar, or identity documents here.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-6" aria-busy={busy}>
          {/* Request type selector */}
          <fieldset className="space-y-2.5" disabled={busy}>
            <legend className="text-sm font-medium text-foreground">
              What are you requesting?
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                role="radio"
                aria-checked={requestType === "existing"}
                disabled={!hasListedShops || busy}
                onClick={() => {
                  setRequestType("existing");
                  setError("");
                  setDuplicateError(false);
                }}
                className={cn(
                  "flex flex-col items-start gap-1.5 rounded-xl border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  requestType === "existing"
                    ? "border-primary bg-primary/5"
                    : "border-border bg-card hover:bg-secondary/40",
                  !hasListedShops && "cursor-not-allowed opacity-60"
                )}
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-heading text-sm font-semibold text-foreground">
                    <Store className="h-4 w-4 text-primary" aria-hidden="true" />
                    <span>An existing listed shop</span>
                  </span>
                  {requestType === "existing" && (
                    <Check className="h-4 w-4 text-primary" aria-hidden="true" />
                  )}
                </span>
                <span className="text-xs text-muted-foreground">
                  {hasListedShops
                    ? `Choose from ${shops.length} published campus ${shops.length === 1 ? "shop" : "shops"}.`
                    : "No public shops are listed yet—use the new shop option."}
                </span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={requestType === "new"}
                disabled={busy}
                onClick={() => {
                  setRequestType("new");
                  setError("");
                  setDuplicateError(false);
                }}
                className={cn(
                  "flex flex-col items-start gap-1.5 rounded-xl border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  requestType === "new"
                    ? "border-primary bg-primary/5"
                    : "border-border bg-card hover:bg-secondary/40"
                )}
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-heading text-sm font-semibold text-foreground">
                    <PlusCircle
                      className="h-4 w-4 text-accent"
                      aria-hidden="true"
                    />
                    <span>A new or unlisted shop</span>
                  </span>
                  {requestType === "new" && (
                    <Check className="h-4 w-4 text-primary" aria-hidden="true" />
                  )}
                </span>
                <span className="text-xs text-muted-foreground">
                  Request a new campus shop listing for administrator review.
                </span>
              </button>
            </div>
          </fieldset>

          {shopsLoadError && (
            <p
              role="status"
              className="rounded-md border border-warning-border bg-warning-subtle/60 px-3 py-2 text-xs text-warning"
            >
              {shopsLoadError}
            </p>
          )}

          {/* Existing shop selection */}
          {requestType === "existing" && hasListedShops && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="shop-directory-search">
                  Select your campus shop
                </Label>
                <button
                  type="button"
                  onClick={() => setRequestType("new")}
                  className="text-xs font-medium text-primary underline-offset-4 hover:underline"
                >
                  Shop not listed? Request a new listing
                </button>
              </div>

              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="shop-directory-search"
                  type="search"
                  placeholder="Search listed shops by name, category, or zone…"
                  value={shopSearch}
                  onChange={(e) => setShopSearch(e.target.value)}
                  disabled={busy}
                  className="pl-9"
                />
              </div>

              <div
                role="listbox"
                aria-label="Listed campus shops"
                className="max-h-60 space-y-2 overflow-y-auto rounded-xl border border-border bg-secondary/20 p-2"
              >
                {filteredShops.length === 0 ? (
                  <div className="px-3 py-6 text-center text-sm text-muted-foreground">
                    <p>No listed shops match &ldquo;{shopSearch.trim()}&rdquo;.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setProposedShopName(shopSearch.trim());
                        setRequestType("new");
                      }}
                      className="mt-2 text-xs font-medium text-primary underline"
                    >
                      Request &ldquo;{shopSearch.trim()}&rdquo; as a new shop
                    </button>
                  </div>
                ) : (
                  filteredShops.map((shop) => {
                    const isSelected = shop.id === selectedShopId;
                    return (
                      <button
                        key={shop.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={busy}
                        onClick={() => {
                          setSelectedShopId(shop.id);
                          setError("");
                          setDuplicateError(false);
                        }}
                        className={cn(
                          "flex w-full items-start justify-between gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                          isSelected
                            ? "border-primary bg-primary/10"
                            : "border-transparent bg-card hover:border-border hover:bg-secondary/50"
                        )}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-heading text-sm font-semibold text-foreground">
                              {shop.name}
                            </span>
                            {shop.categoryName && (
                              <Badge variant="secondary" className="text-[11px]">
                                {shop.categoryName}
                              </Badge>
                            )}
                          </div>
                          {shop.locationLabel && (
                            <p className="flex items-center gap-1 text-xs text-muted-foreground">
                              <MapPin
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">
                                {shop.locationLabel}
                              </span>
                            </p>
                          )}
                        </div>
                        {isSelected && (
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              {selectedShop && (
                <p className="text-xs text-muted-foreground">
                  Selected:{" "}
                  <span className="font-medium text-foreground">
                    {selectedShop.name}
                  </span>
                </p>
              )}
            </div>
          )}

          {/* New shop name input */}
          {requestType === "new" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="proposed-shop-name">Proposed shop name</Label>
                <span className="font-mono text-xs text-muted-foreground">
                  {proposedShopName.length}/{PROPOSED_SHOP_NAME_MAX}
                </span>
              </div>
              <Input
                id="proposed-shop-name"
                name="proposedShopName"
                type="text"
                maxLength={PROPOSED_SHOP_NAME_MAX}
                placeholder="e.g., Campus Corner Canteen"
                value={proposedShopName}
                onChange={(e) => {
                  setProposedShopName(e.target.value);
                  if (error) setError("");
                }}
                disabled={busy}
                required
                aria-describedby="proposed-shop-help"
              />
              <p
                id="proposed-shop-help"
                className="flex items-start gap-1.5 text-xs text-muted-foreground"
              >
                <Building2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  New shop requests remain pending until an administrator
                  verifies your business and publishes the official listing.
                </span>
              </p>
            </div>
          )}

          {/* Relationship selector (optional) */}
          <div className="space-y-2">
            <Label htmlFor="shop-relationship">
              Your role at the shop{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </Label>
            <select
              id="shop-relationship"
              name="relationship"
              value={relationship}
              onChange={(e) => setRelationship(e.target.value)}
              disabled={busy}
              className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="">Select your relationship…</option>
              {SHOPKEEPER_RELATIONSHIPS.map((rel) => (
                <option key={rel} value={rel}>
                  {rel}
                </option>
              ))}
            </select>
          </div>

          {/* Explanation message */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="request-message">
                {requestType === "existing"
                  ? "Why should you receive management access?"
                  : "Tell us about your campus shop"}
              </Label>
              <span className="font-mono text-xs text-muted-foreground">
                {message.length}/{REQUEST_MESSAGE_MAX}
              </span>
            </div>
            <Textarea
              id="request-message"
              name="message"
              rows={4}
              minLength={REQUEST_MESSAGE_MIN}
              maxLength={REQUEST_MESSAGE_MAX}
              placeholder={
                requestType === "existing"
                  ? "Explain your connection to this shop (for example, how long you have operated or managed it and how an administrator can reach you on campus)."
                  : "Describe what your shop offers, where it is located on campus (e.g., near SAC, hall area, or main market), and your typical opening hours."
              }
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (error) setError("");
              }}
              disabled={busy}
              required
              aria-describedby="request-message-help"
            />
            <p
              id="request-message-help"
              className="text-xs text-muted-foreground"
            >
              Minimum {REQUEST_MESSAGE_MIN} characters. Visible only to you and
              platform administrators.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="space-y-2 rounded-md border border-destructive-border bg-destructive-subtle/60 px-3.5 py-2.5 text-sm text-destructive"
            >
              <p>{error}</p>
              {duplicateError && (
                <Link
                  href="/account/shopkeeper-requests"
                  className="inline-block font-medium underline underline-offset-4"
                >
                  View your submitted requests
                </Link>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button type="submit" size="lg" disabled={busy}>
              {busy && (
                <LoaderCircle
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
              )}
              <span>
                {busy
                  ? "Submitting request…"
                  : "Submit shopkeeper request"}
              </span>
            </Button>
            <Button asChild type="button" variant="ghost" size="lg">
              <Link href={PUBLIC_ROUTES.HOME}>Cancel</Link>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
