"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  LoaderCircle,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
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
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import {
  approveShopkeeperRequest,
  rejectShopkeeperRequest,
} from "../approval-actions";
import type { AdminShopOption } from "../lib/approvals-server";
import {
  ADMIN_NOTE_MAX,
  ASSIGNMENT_ROLE_OPTIONS,
  CATALOG_MODE_OPTIONS,
  REJECTION_REASON_MAX,
  REJECTION_REASON_MIN,
  SHOP_TYPE_OPTIONS,
  approveRequestSchema,
  rejectRequestSchema,
  slugifyShopName,
} from "../lib/approval-validation";

interface RequestReviewPanelProps {
  requestId: string;
  applicantName: string;
  isNewShopRequest: boolean;
  existingShopId: string | null;
  shopName: string;
  assignableShops: AdminShopOption[];
  isSelfRequest: boolean;
  applicantEligible: boolean;
}

export function RequestReviewPanel({
  requestId,
  applicantName,
  isNewShopRequest,
  existingShopId,
  shopName,
  assignableShops,
  isSelfRequest,
  applicantEligible,
}: RequestReviewPanelProps) {
  const router = useRouter();
  const [resolutionMode, setResolutionMode] = React.useState<
    "existing" | "draft"
  >(isNewShopRequest && assignableShops.length === 0 ? "draft" : isNewShopRequest ? "draft" : "existing");
  const [assignShopId, setAssignShopId] = React.useState(existingShopId ?? "");
  const [draftName, setDraftName] = React.useState(
    isNewShopRequest ? shopName : ""
  );
  const [draftSlug, setDraftSlug] = React.useState(
    isNewShopRequest ? slugifyShopName(shopName) : ""
  );
  const [draftShopType, setDraftShopType] = React.useState("cafe-canteen");
  const [draftCatalogMode, setDraftCatalogMode] = React.useState("menu");
  const [assignmentRole, setAssignmentRole] = React.useState("manager");
  const [verificationConfirmed, setVerificationConfirmed] =
    React.useState(false);
  const [verificationNote, setVerificationNote] = React.useState("");

  const [rejectionReason, setRejectionReason] = React.useState("");
  const [approveDialogOpen, setApproveDialogOpen] = React.useState(false);
  const [rejectDialogOpen, setRejectDialogOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<"approve" | "reject" | null>(null);
  const [approveError, setApproveError] = React.useState("");
  const [rejectError, setRejectError] = React.useState("");

  const disabledReason = isSelfRequest
    ? "Administrators cannot review their own shopkeeper application."
    : !applicantEligible
      ? "This applicant account is suspended, disabled, or already an administrator and cannot be assigned."
      : null;

  function openApproveConfirmation() {
    setApproveError("");
    const check = approveRequestSchema.safeParse({
      requestId,
      isNewShopRequest,
      resolutionMode: isNewShopRequest ? resolutionMode : "existing",
      assignShopId: isNewShopRequest ? assignShopId : (existingShopId ?? ""),
      draftName,
      draftSlug,
      draftShopType:
        isNewShopRequest && resolutionMode === "draft"
          ? draftShopType
          : undefined,
      draftCatalogMode,
      assignmentRole,
      verificationConfirmed,
      verificationNote,
    });
    if (!check.success) {
      setApproveError(
        check.error.issues[0]?.message ?? "Check the approval fields."
      );
      return;
    }
    setApproveDialogOpen(true);
  }

  async function confirmApprove() {
    if (busy) return;
    setBusy("approve");
    setApproveError("");
    try {
      const formData = new FormData();
      formData.set("requestId", requestId);
      formData.set("isNewShopRequest", String(isNewShopRequest));
      formData.set(
        "resolutionMode",
        isNewShopRequest ? resolutionMode : "existing"
      );
      formData.set(
        "assignShopId",
        isNewShopRequest ? assignShopId : (existingShopId ?? "")
      );
      formData.set("draftName", draftName);
      formData.set("draftSlug", draftSlug);
      formData.set("draftShopType", draftShopType);
      formData.set("draftCatalogMode", draftCatalogMode);
      formData.set("assignmentRole", assignmentRole);
      formData.set("verificationConfirmed", "true");
      formData.set("verificationNote", verificationNote);

      const res = await approveShopkeeperRequest(formData);
      if (!res.ok) {
        const msg = res.error ?? "Unable to approve application.";
        setApproveError(msg);
        toast.error(msg);
        setApproveDialogOpen(false);
        return;
      }

      setApproveDialogOpen(false);
      toast.success(res.message ?? "Application approved.");
      router.refresh();
    } catch {
      toast.error("Unable to connect. No changes were committed.");
    } finally {
      setBusy(null);
    }
  }

  function openRejectConfirmation() {
    setRejectError("");
    const check = rejectRequestSchema.safeParse({
      requestId,
      rejectionReason,
    });
    if (!check.success) {
      setRejectError(
        check.error.issues[0]?.message ?? "Provide a clear rejection reason."
      );
      return;
    }
    setRejectDialogOpen(true);
  }

  async function confirmReject() {
    if (busy) return;
    setBusy("reject");
    setRejectError("");
    try {
      const formData = new FormData();
      formData.set("requestId", requestId);
      formData.set("rejectionReason", rejectionReason);

      const res = await rejectShopkeeperRequest(formData);
      if (!res.ok) {
        const msg = res.error ?? "Unable to reject application.";
        setRejectError(msg);
        toast.error(msg);
        setRejectDialogOpen(false);
        return;
      }

      setRejectDialogOpen(false);
      toast.success(res.message ?? "Application rejected.");
      router.refresh();
    } catch {
      toast.error("Unable to connect. No changes were committed.");
    } finally {
      setBusy(null);
    }
  }

  if (disabledReason) {
    return (
      <Card className="border-warning-border bg-warning-subtle/35">
        <CardHeader>
          <CardTitle className="font-heading text-base">
            Review action unavailable
          </CardTitle>
          <CardDescription>{disabledReason}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Approve & assign card */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2 font-heading text-lg">
            <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
            <span>Verify ownership &amp; approve</span>
          </CardTitle>
          <CardDescription>
            Confirm ownership manually (in person at the shop, via an existing
            owner, or through a campus authority) before approving. Approval
            atomically promotes the account to shopkeeper and creates a scoped
            shop assignment.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {isNewShopRequest ? (
            <div className="space-y-4 rounded-xl border border-border bg-secondary/30 p-4">
              <p className="text-sm font-medium text-foreground">
                Proposed shop resolution
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={resolutionMode === "draft" ? "default" : "outline"}
                  onClick={() => setResolutionMode("draft")}
                  disabled={busy !== null}
                >
                  Create minimal draft shop
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={
                    resolutionMode === "existing" ? "default" : "outline"
                  }
                  onClick={() => setResolutionMode("existing")}
                  disabled={busy !== null || assignableShops.length === 0}
                >
                  Link existing shop ({assignableShops.length})
                </Button>
              </div>

              {resolutionMode === "draft" ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="draft-shop-name">Draft shop name</Label>
                    <Input
                      id="draft-shop-name"
                      value={draftName}
                      maxLength={120}
                      onChange={(e) => {
                        setDraftName(e.target.value);
                        setDraftSlug(slugifyShopName(e.target.value));
                      }}
                      disabled={busy !== null}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="draft-shop-slug">URL slug</Label>
                    <Input
                      id="draft-shop-slug"
                      value={draftSlug}
                      maxLength={100}
                      onChange={(e) =>
                        setDraftSlug(e.target.value.toLowerCase())
                      }
                      disabled={busy !== null}
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="draft-shop-type">Shop type</Label>
                    <select
                      id="draft-shop-type"
                      value={draftShopType}
                      onChange={(e) => setDraftShopType(e.target.value)}
                      disabled={busy !== null}
                      className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground"
                    >
                      {SHOP_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="draft-catalog-mode">Catalogue mode</Label>
                    <select
                      id="draft-catalog-mode"
                      value={draftCatalogMode}
                      onChange={(e) => setDraftCatalogMode(e.target.value)}
                      disabled={busy !== null}
                      className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground"
                    >
                      {CATALOG_MODE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="text-xs text-muted-foreground sm:col-span-2">
                    Draft shops are created as <strong>draft</strong> and{" "}
                    <strong>unverified</strong>, keeping them completely hidden
                    from the public directory until separately published.
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="link-existing-shop">
                    Select existing non-archived shop
                  </Label>
                  <select
                    id="link-existing-shop"
                    value={assignShopId}
                    onChange={(e) => setAssignShopId(e.target.value)}
                    disabled={busy !== null}
                    className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground"
                  >
                    <option value="">Choose a shop…</option>
                    {assignableShops.map((shop) => (
                      <option key={shop.id} value={shop.id}>
                        {shop.name} ({shop.publicationStatus})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-border bg-secondary/30 p-3.5 text-sm">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Shop to assign
              </span>
              <p className="mt-0.5 font-heading font-semibold text-foreground">
                {shopName}
              </p>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="approval-assignment-role">Assignment role</Label>
              <select
                id="approval-assignment-role"
                value={assignmentRole}
                onChange={(e) => setAssignmentRole(e.target.value)}
                disabled={busy !== null}
                className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground"
              >
                {ASSIGNMENT_ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="approval-verification-note">
                Private verification note{" "}
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </Label>
              <span className="font-mono text-xs text-muted-foreground">
                {verificationNote.length}/{ADMIN_NOTE_MAX}
              </span>
            </div>
            <Textarea
              id="approval-verification-note"
              rows={2}
              maxLength={ADMIN_NOTE_MAX}
              placeholder="e.g., Confirmed in person at the shop counter on campus."
              value={verificationNote}
              onChange={(e) => setVerificationNote(e.target.value)}
              disabled={busy !== null}
            />
          </div>

          <div className="flex items-start gap-3 rounded-lg border border-border bg-secondary/35 p-3.5">
            <input
              id="approval-verification-confirm"
              type="checkbox"
              checked={verificationConfirmed}
              onChange={(e) => {
                setVerificationConfirmed(e.target.checked);
                if (approveError) setApproveError("");
              }}
              disabled={busy !== null}
              className="mt-0.5 h-4 w-4 rounded border-input accent-primary"
            />
            <Label
              htmlFor="approval-verification-confirm"
              className="cursor-pointer text-sm leading-snug font-normal text-foreground"
            >
              I confirm that I have manually verified{" "}
              <span className="font-medium">{applicantName}</span> as an
              authorized owner or representative for this campus shop.
            </Label>
          </div>

          {approveError && (
            <p
              role="alert"
              className="rounded-md border border-destructive-border bg-destructive-subtle/60 px-3 py-2 text-sm text-destructive"
            >
              {approveError}
            </p>
          )}

          <Button
            type="button"
            onClick={openApproveConfirmation}
            disabled={busy !== null}
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>Approve &amp; assign shop</span>
          </Button>
        </CardContent>
      </Card>

      <Separator />

      {/* Reject card */}
      <Card className="border-destructive-border/60">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 font-heading text-lg text-destructive">
            <XCircle className="h-5 w-5" aria-hidden="true" />
            <span>Reject application</span>
          </CardTitle>
          <CardDescription>
            Rejection records a reason visible to the applicant, preserves
            application history, and grants no management permissions.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="rejection-reason">Rejection reason</Label>
              <span className="font-mono text-xs text-muted-foreground">
                {rejectionReason.length}/{REJECTION_REASON_MAX}
              </span>
            </div>
            <Textarea
              id="rejection-reason"
              rows={3}
              minLength={REJECTION_REASON_MIN}
              maxLength={REJECTION_REASON_MAX}
              placeholder="Explain clearly why the application could not be verified or approved."
              value={rejectionReason}
              onChange={(e) => {
                setRejectionReason(e.target.value);
                if (rejectError) setRejectError("");
              }}
              disabled={busy !== null}
            />
          </div>

          {rejectError && (
            <p
              role="alert"
              className="rounded-md border border-destructive-border bg-destructive-subtle/60 px-3 py-2 text-sm text-destructive"
            >
              {rejectError}
            </p>
          )}

          <Button
            type="button"
            variant="destructive"
            onClick={openRejectConfirmation}
            disabled={busy !== null}
          >
            <XCircle className="h-4 w-4" aria-hidden="true" />
            <span>Reject application</span>
          </Button>
        </CardContent>
      </Card>

      {/* Approve confirmation dialog */}
      <Dialog open={approveDialogOpen} onOpenChange={setApproveDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm approval &amp; shop assignment</DialogTitle>
            <DialogDescription>
              This will grant <strong>{applicantName}</strong> the shopkeeper
              role and active <strong>{assignmentRole}</strong> access to{" "}
              <strong>
                {isNewShopRequest && resolutionMode === "draft"
                  ? `${draftName} (new hidden draft shop)`
                  : assignableShops.find(
                      (s) =>
                        s.id ===
                        (isNewShopRequest ? assignShopId : existingShopId)
                    )?.name ?? shopName}
              </strong>
              .
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={busy === "approve"}>
                Cancel
              </Button>
            </DialogClose>
            <Button onClick={confirmApprove} disabled={busy === "approve"}>
              {busy === "approve" && (
                <LoaderCircle
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
              )}
              <span>
                {busy === "approve" ? "Approving…" : "Confirm approval"}
              </span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject confirmation dialog */}
      <Dialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm application rejection</DialogTitle>
            <DialogDescription>
              Reject <strong>{applicantName}</strong>&apos;s application with the
              recorded reason? No shopkeeper permissions will be granted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={busy === "reject"}>
                Cancel
              </Button>
            </DialogClose>
            <Button
              variant="destructive"
              onClick={confirmReject}
              disabled={busy === "reject"}
            >
              {busy === "reject" && (
                <LoaderCircle
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
              )}
              <span>
                {busy === "reject" ? "Rejecting…" : "Confirm rejection"}
              </span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
