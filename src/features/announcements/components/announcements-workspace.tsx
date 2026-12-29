"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Archive,
  CalendarClock,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Megaphone,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  StopCircle,
  Tag,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/layout/state-blocks";
import { ItemAvailabilityBadge } from "@/components/shared/status-indicators";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PUBLIC_ROUTES } from "@/config/routes";
import { AuthorizedImage } from "@/features/media/components/authorized-image";
import { formatCampusTimestamp } from "@/features/shops/lib/effective-status";
import { getShopPublicationMeta } from "@/features/shopkeeper/lib/dashboard-helpers";
import { transitionShopAnnouncementAction } from "../announcements-actions";
import {
  ALL_ANNOUNCEMENT_CATEGORIES,
  ANNOUNCEMENT_CATEGORY_META,
  MODERATION_NOTE_MAX,
  resolveCampusDateTimeIso,
  toIstDateTimeInputs,
  type AnnouncementCategory,
  type AnnouncementLifecyclePhase,
  type AnnouncementTransitionAction,
} from "../lib/announcements-validation";
import type {
  ShopAnnouncementsWorkspaceData,
  WorkspaceAnnouncement,
} from "../lib/announcements-server";
import { AnnouncementFormDialog } from "./announcement-form-dialog";

interface AnnouncementsWorkspaceProps {
  data: ShopAnnouncementsWorkspaceData;
  actorMode: "shopkeeper" | "admin";
}

function phaseBadgeProps(phase: AnnouncementLifecyclePhase): {
  label: string;
  variant: "success" | "info" | "warning" | "secondary" | "outline";
} {
  switch (phase) {
    case "active":
      return { label: "Active", variant: "success" };
    case "scheduled":
      return { label: "Scheduled", variant: "info" };
    case "expired":
      return { label: "Expired", variant: "warning" };
    case "draft":
      return { label: "Draft", variant: "secondary" };
    case "archived":
      return { label: "Archived", variant: "outline" };
  }
}

function formatInr(amount: number): string {
  return `₹${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
}

export function AnnouncementsWorkspace({
  data,
  actorMode,
}: AnnouncementsWorkspaceProps) {
  const router = useRouter();
  const { shop, announcements, linkableItems, counts } = data;
  const pub = getShopPublicationMeta(
    shop.publicationStatus,
    shop.verificationStatus
  );
  const isArchivedShop = shop.publicationStatus === "archived";

  const [search, setSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState<"all" | "notice" | "offer">("all");
  const [categoryFilter, setCategoryFilter] = React.useState<"all" | AnnouncementCategory>("all");
  const [phaseFilter, setPhaseFilter] = React.useState<
    "all" | AnnouncementLifecyclePhase
  >("all");
  const [showPublicPreview, setShowPublicPreview] = React.useState(false);

  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<WorkspaceAnnouncement | null>(null);

  const [feedback, setFeedback] = React.useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  // Action dialog state
  const [pendingAction, setPendingAction] = React.useState<{
    item: WorkspaceAnnouncement;
    action: AnnouncementTransitionAction;
  } | null>(null);
  const [extendDate, setExtendDate] = React.useState("");
  const [extendTime, setExtendTime] = React.useState("22:00");
  const [moderationNote, setModerationNote] = React.useState("");
  const [actionBusy, setActionBusy] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return announcements.filter((a) => {
      if (typeFilter !== "all" && a.announcementType !== typeFilter) return false;
      if (categoryFilter !== "all" && a.category !== categoryFilter) return false;
      if (phaseFilter !== "all" && a.lifecyclePhase !== phaseFilter) return false;
      if (q) {
        const hay = `${a.title} ${a.content} ${a.headlineBadge} ${a.linkedItems
          .map((i) => i.name)
          .join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [announcements, search, typeFilter, categoryFilter, phaseFilter]);

  const publicPreviewItems = React.useMemo(
    () =>
      announcements.filter(
        (a) =>
          a.lifecyclePhase === "active" ||
          (a.lifecyclePhase === "scheduled" && a.showUpcomingPublicly)
      ),
    [announcements]
  );

  function openCreateDialog() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEditDialog(item: WorkspaceAnnouncement) {
    setEditing(item);
    setFormOpen(true);
  }

  function openActionDialog(
    item: WorkspaceAnnouncement,
    action: AnnouncementTransitionAction
  ) {
    setActionError(null);
    setModerationNote("");
    if (action === "extend_expiry") {
      const base = toIstDateTimeInputs(item.expiresAt);
      setExtendDate(base.date || data.todayIso);
      setExtendTime(base.time || "22:00");
    }
    setPendingAction({ item, action });
  }

  async function runQuickPin(item: WorkspaceAnnouncement) {
    setFeedback(null);
    const res = await transitionShopAnnouncementAction({
      shopId: shop.id,
      announcementId: item.id,
      action: "toggle_pin",
      expectedUpdatedAt: item.updatedAt,
      checkConcurrency: true,
    });
    if (!res.ok) {
      setFeedback({ kind: "error", text: res.error ?? "Unable to update pin." });
      return;
    }
    setFeedback({
      kind: "success",
      text: item.isPinned
        ? `Unpinned "${item.title}".`
        : `Pinned "${item.title}" to top of shop page.`,
    });
    router.refresh();
  }

  async function confirmPendingAction() {
    if (!pendingAction) return;
    setActionError(null);

    let newExpiresAtIso: string | null = null;
    if (pendingAction.action === "extend_expiry") {
      const resolved = resolveCampusDateTimeIso(extendDate, extendTime);
      if (!resolved.ok || !resolved.iso) {
        setActionError(
          resolved.ok
            ? "Select both a future date and time (IST)."
            : resolved.error
        );
        return;
      }
      newExpiresAtIso = resolved.iso;
    }

    if (
      (pendingAction.action === "moderate_unpublish" ||
        pendingAction.action === "moderate_archive") &&
      !moderationNote.trim()
    ) {
      setActionError("Enter a private moderation note explaining this action.");
      return;
    }

    setActionBusy(true);
    const res = await transitionShopAnnouncementAction({
      shopId: shop.id,
      announcementId: pendingAction.item.id,
      action: pendingAction.action,
      newExpiresAtIso,
      moderationNote: moderationNote.trim() || null,
      expectedUpdatedAt: pendingAction.item.updatedAt,
      checkConcurrency: true,
    });
    setActionBusy(false);

    if (!res.ok) {
      setActionError(res.error ?? "Unable to update this announcement.");
      return;
    }

    const labelMap: Record<AnnouncementTransitionAction, string> = {
      publish: "Published",
      unpublish: "Moved to draft",
      cancel_early: "Ended early",
      extend_expiry: "Extended validity for",
      archive: "Archived",
      restore: "Restored to draft",
      toggle_pin: "Updated pin for",
      moderate_unpublish: "Moderated & unpublished",
      moderate_archive: "Moderated & archived",
    };

    setFeedback({
      kind: "success",
      text: `${labelMap[pendingAction.action]} "${pendingAction.item.title}".`,
    });
    setPendingAction(null);
    router.refresh();
  }

  const hasFilters =
    search.trim().length > 0 ||
    typeFilter !== "all" ||
    categoryFilter !== "all" ||
    phaseFilter !== "all";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={pub.publicationVariant}>{pub.publicationLabel}</Badge>
            <Badge variant={pub.verificationVariant}>
              {pub.verificationLabel}
            </Badge>
            {actorMode === "admin" && (
              <Badge variant="outline">Administrator Oversight</Badge>
            )}
          </div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {`${shop.name} — Announcements & Offers`}
          </h1>
          <p className="text-sm text-muted-foreground">
            Publish shop notices, restock updates, daily specials, and
            limited-duration promotional offers. All schedules use Campus
            Standard Time (IST).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowPublicPreview((v) => !v)}
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            <span>
              {showPublicPreview ? "Hide public preview" : "Public preview"}
            </span>
          </Button>
          {pub.isPubliclyDiscoverable && (
            <Button asChild size="sm" variant="outline">
              <Link href={PUBLIC_ROUTES.SHOP_DETAIL(shop.slug)}>
                <span>Public shop page</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            disabled={isArchivedShop}
            onClick={openCreateDialog}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New announcement or offer</span>
          </Button>
        </div>
      </div>

      {/* Notices for archived or unpublished shops */}
      {isArchivedShop ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-destructive/35 bg-destructive/10 px-4 py-3 text-sm text-foreground"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <div>
            <p className="font-medium">Shop is archived (read-only)</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Announcements and offers cannot be created or modified while this
              shop is archived. Restore the shop to draft first if needed.
            </p>
          </div>
        </div>
      ) : !pub.isPubliclyDiscoverable ? (
        <div
          role="note"
          className="flex items-start gap-3 rounded-xl border border-warning-border bg-warning-subtle/40 px-4 py-3 text-sm text-foreground"
        >
          <EyeOff
            className="mt-0.5 h-4 w-4 shrink-0 text-warning"
            aria-hidden="true"
          />
          <div>
            <p className="font-medium">Shop is not publicly listed yet</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {pub.visibilityExplanation} You can still prepare announcements
              and offers privately here — they will remain hidden from public
              visitors until the shop is verified and published.
            </p>
          </div>
        </div>
      ) : null}

      {/* Feedback alert */}
      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm ${
            feedback.kind === "success"
              ? "border-status-open-border bg-status-open-bg/60 text-foreground"
              : "border-destructive/40 bg-destructive/10 text-destructive"
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.kind === "success" ? (
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-status-open"
                aria-hidden="true"
              />
            ) : (
              <AlertTriangle
                className="h-4 w-4 shrink-0"
                aria-hidden="true"
              />
            )}
            <span>{feedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="rounded p-1 hover:bg-background/60"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Real Database Summary Counts */}
      <section
        aria-label="Announcement and offer summary counts"
        className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7"
      >
        {[
          { label: "Active notices", value: counts.activeAnnouncements, phase: "active" as const, type: "notice" as const },
          { label: "Scheduled notices", value: counts.scheduledAnnouncements, phase: "scheduled" as const, type: "notice" as const },
          { label: "Active offers", value: counts.activeOffers, phase: "active" as const, type: "offer" as const },
          { label: "Upcoming offers", value: counts.upcomingOffers, phase: "scheduled" as const, type: "offer" as const },
          { label: "Expired offers", value: counts.expiredOffers, phase: "expired" as const, type: "offer" as const },
          { label: "Drafts", value: counts.drafts, phase: "draft" as const, type: "all" as const },
          { label: "Archived", value: counts.archived, phase: "archived" as const, type: "all" as const },
        ].map((metric) => (
          <button
            key={metric.label}
            type="button"
            onClick={() => {
              setPhaseFilter(metric.phase);
              setTypeFilter(metric.type);
            }}
            className="rounded-xl border border-border bg-card p-3 text-left shadow-xs transition-colors hover:border-primary/40 hover:bg-secondary/25"
          >
            <p className="text-[11px] font-medium text-muted-foreground">
              {metric.label}
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-foreground tabular-nums">
              {metric.value}
            </p>
          </button>
        ))}
      </section>

      {/* Public Preview Drawer */}
      {showPublicPreview && (
        <Card className="border-primary/30 bg-secondary/20">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 font-heading text-base">
              <Eye className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Public Preview ({publicPreviewItems.length} visible)</span>
            </CardTitle>
            <CardDescription className="text-xs">
              {pub.isPubliclyDiscoverable
                ? "This is what students currently see on your shop page and /announcements. Draft, archived, expired, and private scheduled entries are excluded."
                : "Your shop is currently private. Once verified and published, these active entries will appear publicly."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {publicPreviewItems.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border bg-card/70 px-4 py-5 text-center text-xs text-muted-foreground">
                No announcements or offers are currently visible to public
                visitors.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {publicPreviewItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg border border-border bg-card p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant={
                          item.announcementType === "offer" ? "accent" : "secondary"
                        }
                      >
                        {item.headlineBadge}
                      </Badge>
                      {item.isPinned && <Badge variant="outline">Pinned</Badge>}
                      {item.lifecyclePhase === "scheduled" && (
                        <Badge variant="info">Upcoming</Badge>
                      )}
                    </div>
                    <p className="mt-2 font-heading text-sm font-bold text-foreground">
                      {item.title}
                    </p>
                    <p className="mt-1 line-clamp-2 text-muted-foreground">
                      {item.content}
                    </p>
                    {item.expiresAt && (
                      <p className="mt-2 font-mono text-[11px] text-muted-foreground">
                        {`Valid until ${formatCampusTimestamp(item.expiresAt)} IST`}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Search & Filter Bar */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search titles, descriptions, badges, or linked items..."
              className="h-9 pl-9 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by content group"
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as "all" | "notice" | "offer")
              }
              className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
            >
              <option value="all">All types</option>
              <option value="notice">Shop notices</option>
              <option value="offer">Promotional offers</option>
            </select>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(
                  e.target.value as "all" | AnnouncementCategory
                )
              }
              className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
            >
              <option value="all">All categories</option>
              {ALL_ANNOUNCEMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {ANNOUNCEMENT_CATEGORY_META[c].label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by lifecycle state"
              value={phaseFilter}
              onChange={(e) =>
                setPhaseFilter(
                  e.target.value as "all" | AnnouncementLifecyclePhase
                )
              }
              className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
            >
              <option value="all">All states</option>
              <option value="active">Active</option>
              <option value="scheduled">Scheduled / Upcoming</option>
              <option value="expired">Expired</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>

            {hasFilters && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSearch("");
                  setTypeFilter("all");
                  setCategoryFilter("all");
                  setPhaseFilter("all");
                }}
              >
                Clear
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Announcements List */}
      {announcements.length === 0 ? (
        <EmptyState
          icon={<Megaphone className="h-5 w-5" aria-hidden="true" />}
          title="No announcements or offers yet"
          description="Create your first shop notice, daily special, or limited-time discount offer for NIT Rourkela students."
          action={
            !isArchivedShop ? (
              <Button type="button" size="sm" onClick={openCreateDialog}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Create announcement or offer</span>
              </Button>
            ) : undefined
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="h-5 w-5" aria-hidden="true" />}
          title="No matching announcements or offers"
          description="Adjust your search or clear active filters to view all entries."
          action={
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setSearch("");
                setTypeFilter("all");
                setCategoryFilter("all");
                setPhaseFilter("all");
              }}
            >
              Reset filters
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const pBadge = phaseBadgeProps(item.lifecyclePhase);
            const catMeta = ANNOUNCEMENT_CATEGORY_META[item.category];

            return (
              <Card
                key={item.id}
                className={
                  item.lifecyclePhase === "archived"
                    ? "opacity-80"
                    : item.isPinned
                      ? "border-accent/55"
                      : undefined
                }
              >
                <CardContent className="p-4 sm:p-5">
                  <div className="flex flex-col gap-4 sm:flex-row">
                    {item.imageSignedUrl && (
                      <div className="aspect-[16/10] w-full shrink-0 overflow-hidden rounded-lg border border-border bg-muted sm:w-44">
                        <AuthorizedImage
                          src={item.imageSignedUrl}
                          alt={item.imageAltText ?? item.title}
                          fallbackLabel="Announcement"
                        />
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={pBadge.variant}>{pBadge.label}</Badge>
                          <Badge
                            variant={
                              item.announcementType === "offer"
                                ? "accent"
                                : "secondary"
                            }
                          >
                            {item.announcementType === "offer" ? (
                              <Tag className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <Megaphone className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>{item.headlineBadge}</span>
                          </Badge>
                          <Badge variant="outline" className="text-[11px]">
                            {catMeta.label}
                          </Badge>
                          {item.isPinned && (
                            <Badge variant="info" className="text-[11px]">
                              <Pin className="h-3 w-3" aria-hidden="true" />
                              <span>Pinned</span>
                            </Badge>
                          )}
                          {item.lifecyclePhase === "scheduled" &&
                            item.showUpcomingPublicly && (
                              <Badge variant="outline" className="text-[11px]">
                                Publicly announced upcoming
                              </Badge>
                            )}
                        </div>
                        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                          {`Updated ${formatCampusTimestamp(item.updatedAt)} IST`}
                        </span>
                      </div>

                      <div>
                        <h2 className="font-heading text-base font-bold text-foreground sm:text-lg">
                          {item.title}
                        </h2>
                        <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                          {item.content}
                        </p>
                      </div>

                      {/* Validity timestamps */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          <span>{`Starts: ${formatCampusTimestamp(item.startsAt)} IST`}</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <CalendarClock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          <span>
                            {item.expiresAt
                              ? `Expires: ${formatCampusTimestamp(item.expiresAt)} IST`
                              : "No automatic expiry"}
                          </span>
                        </span>
                      </div>

                      {/* Linked Catalogue Items */}
                      {item.linkedItems.length > 0 && (
                        <div className="space-y-1.5 rounded-lg border border-border/80 bg-secondary/25 p-3">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                            {`Linked catalogue items (${item.linkedItems.length})`}
                          </p>
                          <div className="grid gap-1.5 sm:grid-cols-2">
                            {item.linkedItems.map((li) => (
                              <div
                                key={li.itemId}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 bg-card px-2.5 py-1.5 text-xs"
                              >
                                <span className="truncate font-medium text-foreground">
                                  {li.name}
                                </span>
                                <div className="flex items-center gap-2">
                                  {li.computedPromoPrice !== null &&
                                  (li.originalPrice ?? li.price) !== null ? (
                                    <span className="font-mono text-[11px]">
                                      <span className="mr-1 line-through text-muted-foreground">
                                        {formatInr(
                                          (li.originalPrice ?? li.price)!
                                        )}
                                      </span>
                                      <span className="font-semibold text-status-open">
                                        {formatInr(li.computedPromoPrice)}
                                      </span>
                                      {li.savingsPercent !== null && (
                                        <span className="ml-1 text-[10px] text-accent">
                                          {`(${li.savingsPercent}% off)`}
                                        </span>
                                      )}
                                    </span>
                                  ) : li.price !== null ? (
                                    <span className="font-mono text-[11px] text-muted-foreground">
                                      {formatInr(li.price)}
                                    </span>
                                  ) : null}
                                  <ItemAvailabilityBadge
                                    state={li.availabilityStatus}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Private Moderation Note (visible only in authorized management workspace) */}
                      {item.moderationNote && (
                        <div className="flex items-start gap-2 rounded-lg border border-warning-border bg-warning-subtle/35 px-3 py-2 text-xs">
                          <ShieldAlert
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning"
                            aria-hidden="true"
                          />
                          <div>
                            <p className="font-semibold text-foreground">
                              Private administrator moderation note
                            </p>
                            <p className="mt-0.5 text-muted-foreground">
                              {item.moderationNote}
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Action Controls */}
                      {!isArchivedShop && (
                        <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
                          {item.lifecyclePhase !== "archived" && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => openEditDialog(item)}
                            >
                              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Edit</span>
                            </Button>
                          )}

                          {item.lifecyclePhase === "draft" && (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => openActionDialog(item, "publish")}
                            >
                              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Publish</span>
                            </Button>
                          )}

                          {(item.lifecyclePhase === "active" ||
                            item.lifecyclePhase === "scheduled") && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  openActionDialog(item, "unpublish")
                                }
                              >
                                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Unpublish</span>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  openActionDialog(item, "cancel_early")
                                }
                              >
                                <StopCircle
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>End early</span>
                              </Button>
                            </>
                          )}

                          {(item.lifecyclePhase === "active" ||
                            item.lifecyclePhase === "scheduled" ||
                            item.lifecyclePhase === "expired") && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                openActionDialog(item, "extend_expiry")
                              }
                            >
                              <CalendarClock
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Extend validity</span>
                            </Button>
                          )}

                          {item.lifecyclePhase !== "archived" && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => void runQuickPin(item)}
                            >
                              {item.isPinned ? (
                                <>
                                  <PinOff
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>Unpin</span>
                                </>
                              ) : (
                                <>
                                  <Pin
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>Pin</span>
                                </>
                              )}
                            </Button>
                          )}

                          {item.lifecyclePhase !== "archived" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="text-muted-foreground hover:text-destructive"
                              onClick={() => openActionDialog(item, "archive")}
                            >
                              <Archive
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Archive</span>
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => openActionDialog(item, "restore")}
                            >
                              <RotateCcw
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Restore to draft</span>
                            </Button>
                          )}

                          {/* Administrator Moderation Controls */}
                          {actorMode === "admin" &&
                            item.lifecyclePhase !== "archived" && (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="border-warning-border text-warning hover:bg-warning-subtle/40"
                                  onClick={() =>
                                    openActionDialog(item, "moderate_unpublish")
                                  }
                                >
                                  <ShieldAlert
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>Moderate &amp; Unpublish</span>
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="border-destructive/40 text-destructive hover:bg-destructive/10"
                                  onClick={() =>
                                    openActionDialog(item, "moderate_archive")
                                  }
                                >
                                  <ShieldAlert
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>Moderate &amp; Archive</span>
                                </Button>
                              </>
                            )}
                        </div>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Dialog */}
      <AnnouncementFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        shopId={shop.id}
        shopName={shop.name}
        actorMode={actorMode}
        editing={editing}
        linkableItems={linkableItems}
        onSaved={(msg) => {
          setFeedback({ kind: "success", text: msg });
          router.refresh();
        }}
      />

      {/* Lifecycle / Moderation Confirmation Dialog */}
      <Dialog
        open={Boolean(pendingAction)}
        onOpenChange={(v) => {
          if (!v && !actionBusy) setPendingAction(null);
        }}
      >
        <DialogContent className="max-w-md">
          {pendingAction && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {pendingAction.action === "publish" && "Publish announcement?"}
                  {pendingAction.action === "unpublish" &&
                    "Unpublish to draft?"}
                  {pendingAction.action === "cancel_early" &&
                    "End this promotion early?"}
                  {pendingAction.action === "extend_expiry" &&
                    "Extend validity window"}
                  {pendingAction.action === "archive" && "Archive entry?"}
                  {pendingAction.action === "restore" && "Restore to draft?"}
                  {pendingAction.action === "moderate_unpublish" &&
                    "Moderate & Unpublish"}
                  {pendingAction.action === "moderate_archive" &&
                    "Moderate & Archive"}
                </DialogTitle>
                <DialogDescription>
                  {`Target: "${pendingAction.item.title}"`}
                </DialogDescription>
              </DialogHeader>

              {actionError && (
                <p
                  role="alert"
                  className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                >
                  {actionError}
                </p>
              )}

              {pendingAction.action === "extend_expiry" && (
                <div className="space-y-2">
                  <Label className="text-xs">New expiry date &amp; time (IST)</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      type="date"
                      value={extendDate}
                      onChange={(e) => setExtendDate(e.target.value)}
                    />
                    <Input
                      type="time"
                      value={extendTime}
                      onChange={(e) => setExtendTime(e.target.value)}
                    />
                  </div>
                </div>
              )}

              {(pendingAction.action === "moderate_unpublish" ||
                pendingAction.action === "moderate_archive") && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="mod-note" className="text-xs">
                      Private moderation reason (recorded in audit log)
                    </Label>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {moderationNote.length}/{MODERATION_NOTE_MAX}
                    </span>
                  </div>
                  <Textarea
                    id="mod-note"
                    value={moderationNote}
                    maxLength={MODERATION_NOTE_MAX}
                    rows={3}
                    onChange={(e) => setModerationNote(e.target.value)}
                    placeholder="Explain why this notice or offer was removed from public display (never shown to public visitors)."
                  />
                </div>
              )}

              <DialogFooter className="gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={actionBusy}
                  onClick={() => setPendingAction(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant={
                    pendingAction.action === "archive" ||
                    pendingAction.action === "moderate_archive" ||
                    pendingAction.action === "cancel_early"
                      ? "destructive"
                      : "default"
                  }
                  disabled={actionBusy}
                  onClick={() => void confirmPendingAction()}
                >
                  {actionBusy && (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  )}
                  <span>Confirm</span>
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
