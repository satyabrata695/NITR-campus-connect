"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Ban,
  Calendar,
  LoaderCircle,
  PlusCircle,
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
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  assignShopkeeperToShop,
  revokeShopkeeperAssignment,
} from "../approval-actions";
import type {
  AdminAssignmentItem,
  AdminShopOption,
} from "../lib/approvals-server";
import {
  ADMIN_NOTE_MAX,
  ASSIGNMENT_ROLE_OPTIONS,
  assignShopkeeperSchema,
} from "../lib/approval-validation";

interface AssignmentManagerPanelProps {
  userId: string;
  userName: string;
  userEligible: boolean;
  isSelf: boolean;
  assignments: AdminAssignmentItem[];
  assignableShops: AdminShopOption[];
  sourceInvitationId?: string | null;
}

function formatDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

export function AssignmentManagerPanel({
  userId,
  userName,
  userEligible,
  isSelf,
  assignments,
  assignableShops,
  sourceInvitationId,
}: AssignmentManagerPanelProps) {
  const router = useRouter();
  const activeShopIds = new Set(
    assignments
      .filter((a) => a.assignmentStatus === "active")
      .map((a) => a.shopId)
  );
  const availableShops = assignableShops.filter(
    (s) => !activeShopIds.has(s.id)
  );

  const [shopId, setShopId] = React.useState("");
  const [assignmentRole, setAssignmentRole] = React.useState("manager");
  const [verificationConfirmed, setVerificationConfirmed] =
    React.useState(false);
  const [verificationNote, setVerificationNote] = React.useState("");
  const [assignError, setAssignError] = React.useState("");
  const [assignDialogOpen, setAssignDialogOpen] = React.useState(false);

  const [revokingTarget, setRevokingTarget] =
    React.useState<AdminAssignmentItem | null>(null);
  const [revocationNote, setRevocationNote] = React.useState("");
  const [busy, setBusy] = React.useState<"assign" | "revoke" | null>(null);

  function openAssignConfirmation() {
    setAssignError("");
    const check = assignShopkeeperSchema.safeParse({
      userId,
      shopId,
      assignmentRole,
      sourceInvitationId: sourceInvitationId ?? "",
      verificationConfirmed,
      verificationNote,
    });
    if (!check.success) {
      setAssignError(
        check.error.issues[0]?.message ?? "Check the assignment fields."
      );
      return;
    }
    setAssignDialogOpen(true);
  }

  async function confirmAssign() {
    if (busy) return;
    setBusy("assign");
    setAssignError("");
    try {
      const formData = new FormData();
      formData.set("userId", userId);
      formData.set("shopId", shopId);
      formData.set("assignmentRole", assignmentRole);
      if (sourceInvitationId) {
        formData.set("sourceInvitationId", sourceInvitationId);
      }
      formData.set("verificationConfirmed", "true");
      formData.set("verificationNote", verificationNote);

      const res = await assignShopkeeperToShop(formData);
      if (!res.ok) {
        const msg = res.error ?? "Unable to assign shop.";
        setAssignError(msg);
        toast.error(msg);
        setAssignDialogOpen(false);
        return;
      }

      setAssignDialogOpen(false);
      setShopId("");
      setVerificationConfirmed(false);
      setVerificationNote("");
      toast.success(res.message ?? "Shop assigned.");
      router.refresh();
    } catch {
      toast.error("Unable to connect. No changes were committed.");
    } finally {
      setBusy(null);
    }
  }

  async function confirmRevoke() {
    if (busy || !revokingTarget) return;
    setBusy("revoke");
    try {
      const formData = new FormData();
      formData.set("assignmentId", revokingTarget.id);
      formData.set("userId", userId);
      formData.set("revocationNote", revocationNote);

      const res = await revokeShopkeeperAssignment(formData);
      if (!res.ok) {
        toast.error(res.error ?? "Unable to revoke assignment.");
        setRevokingTarget(null);
        return;
      }

      setRevokingTarget(null);
      setRevocationNote("");
      toast.success(res.message ?? "Assignment revoked.");
      router.refresh();
    } catch {
      toast.error("Unable to connect. No changes were committed.");
    } finally {
      setBusy(null);
    }
  }

  const activeAssignments = assignments.filter(
    (a) => a.assignmentStatus === "active"
  );
  const historicalAssignments = assignments.filter(
    (a) => a.assignmentStatus !== "active"
  );

  return (
    <div className="space-y-6">
      {/* Active assignments */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="font-heading text-lg">
            Active shop assignments ({activeAssignments.length})
          </CardTitle>
          <CardDescription>
            Revoking an assignment immediately blocks subsequent management
            requests for that shop while preserving unrelated assignments and
            the underlying user account.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {activeAssignments.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border bg-secondary/25 px-4 py-6 text-center text-sm text-muted-foreground">
              No active shop assignments. This user cannot access shopkeeper
              management routes.
            </p>
          ) : (
            activeAssignments.map((a) => (
              <div
                key={a.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Store
                      className="h-4 w-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <span className="font-heading text-sm font-semibold text-foreground">
                      {a.shopName}
                    </span>
                    <Badge variant="success">Active · {a.assignmentRole}</Badge>
                    <Badge variant="outline" className="text-[11px]">
                      {a.shopPublicationStatus}
                    </Badge>
                  </div>
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3" aria-hidden="true" />
                      <span>Updated {formatDate(a.updatedAt)}</span>
                    </span>
                    {a.assignedByName && (
                      <span>Assigned by {a.assignedByName}</span>
                    )}
                  </p>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-fit border-destructive-border text-destructive hover:bg-destructive-subtle hover:text-destructive"
                  disabled={busy !== null}
                  onClick={() => {
                    setRevokingTarget(a);
                    setRevocationNote("");
                  }}
                >
                  <Ban className="h-4 w-4" aria-hidden="true" />
                  <span>Revoke</span>
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Assign a shop */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 font-heading text-lg">
            <PlusCircle className="h-5 w-5 text-primary" aria-hidden="true" />
            <span>Assign a campus shop</span>
          </CardTitle>
          <CardDescription>
            {sourceInvitationId
              ? "Assigning a shop to this activated invited account after manual ownership verification."
              : "Grant scoped management access for a specific non-archived shop after manual ownership verification."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isSelf || !userEligible ? (
            <p className="rounded-lg border border-warning-border bg-warning-subtle/40 px-4 py-3 text-sm text-warning">
              {isSelf
                ? "Administrators cannot assign shops to their own account."
                : "This user account is suspended, disabled, or an administrator and cannot receive shopkeeper assignments."}
            </p>
          ) : availableShops.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border bg-secondary/25 px-4 py-4 text-sm text-muted-foreground">
              {assignableShops.length === 0
                ? "No non-archived shops exist yet. Create a draft shop via a proposed-shop application or once Step 20 shop management launches."
                : "All non-archived shops are already actively assigned to this user."}
            </p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="assign-shop-select">Campus shop</Label>
                  <select
                    id="assign-shop-select"
                    value={shopId}
                    onChange={(e) => {
                      setShopId(e.target.value);
                      if (assignError) setAssignError("");
                    }}
                    disabled={busy !== null}
                    className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground"
                  >
                    <option value="">Select a shop…</option>
                    {availableShops.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.publicationStatus})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="assign-role-select">Assignment role</Label>
                  <select
                    id="assign-role-select"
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
                  <Label htmlFor="assign-verification-note">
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
                  id="assign-verification-note"
                  rows={2}
                  maxLength={ADMIN_NOTE_MAX}
                  placeholder="Record how ownership or management authority was confirmed."
                  value={verificationNote}
                  onChange={(e) => setVerificationNote(e.target.value)}
                  disabled={busy !== null}
                />
              </div>

              <div className="flex items-start gap-3 rounded-lg border border-border bg-secondary/35 p-3.5">
                <input
                  id="assign-verification-confirm"
                  type="checkbox"
                  checked={verificationConfirmed}
                  onChange={(e) => {
                    setVerificationConfirmed(e.target.checked);
                    if (assignError) setAssignError("");
                  }}
                  disabled={busy !== null}
                  className="mt-0.5 h-4 w-4 rounded border-input accent-primary"
                />
                <Label
                  htmlFor="assign-verification-confirm"
                  className="cursor-pointer text-sm leading-snug font-normal text-foreground"
                >
                  I confirm that I have manually verified{" "}
                  <span className="font-medium">{userName}</span>&apos;s
                  relationship to the selected shop.
                </Label>
              </div>

              {assignError && (
                <p
                  role="alert"
                  className="rounded-md border border-destructive-border bg-destructive-subtle/60 px-3 py-2 text-sm text-destructive"
                >
                  {assignError}
                </p>
              )}

              <Button
                type="button"
                onClick={openAssignConfirmation}
                disabled={busy !== null}
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                <span>Assign shop</span>
              </Button>
            </>
          )}
        </CardContent>
      </Card>

      {/* Historical / revoked assignments */}
      {historicalAssignments.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="font-heading text-base">
              Historical assignments ({historicalAssignments.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {historicalAssignments.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-secondary/25 px-3.5 py-2.5 text-sm"
              >
                <span className="font-medium text-foreground">{a.shopName}</span>
                <div className="flex items-center gap-2">
                  <Badge variant="secondary">{a.assignmentStatus}</Badge>
                  <span className="text-xs text-muted-foreground">
                    {formatDate(a.updatedAt)}
                  </span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Confirm assignment dialog */}
      <Dialog open={assignDialogOpen} onOpenChange={setAssignDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm shopkeeper assignment</DialogTitle>
            <DialogDescription>
              Grant <strong>{userName}</strong> active{" "}
              <strong>{assignmentRole}</strong> access to{" "}
              <strong>
                {availableShops.find((s) => s.id === shopId)?.name ??
                  "selected shop"}
              </strong>
              ?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={busy === "assign"}>
                Cancel
              </Button>
            </DialogClose>
            <Button onClick={confirmAssign} disabled={busy === "assign"}>
              {busy === "assign" && (
                <LoaderCircle
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
              )}
              <span>{busy === "assign" ? "Assigning…" : "Confirm assignment"}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm revocation dialog */}
      <Dialog
        open={Boolean(revokingTarget)}
        onOpenChange={(open) => {
          if (!open) setRevokingTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revoke shop assignment?</DialogTitle>
            <DialogDescription>
              This will immediately revoke <strong>{userName}</strong>&apos;s
              management access to{" "}
              <strong>{revokingTarget?.shopName}</strong>. Historical records
              and any other active shop assignments will be preserved.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="revocation-note">
              Revocation note{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </Label>
            <Textarea
              id="revocation-note"
              rows={2}
              maxLength={ADMIN_NOTE_MAX}
              placeholder="Optional internal reason for revoking this assignment."
              value={revocationNote}
              onChange={(e) => setRevocationNote(e.target.value)}
              disabled={busy === "revoke"}
            />
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={busy === "revoke"}>
                Cancel
              </Button>
            </DialogClose>
            <Button
              variant="destructive"
              onClick={confirmRevoke}
              disabled={busy === "revoke"}
            >
              {busy === "revoke" && (
                <LoaderCircle
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
              )}
              <span>{busy === "revoke" ? "Revoking…" : "Revoke access"}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
