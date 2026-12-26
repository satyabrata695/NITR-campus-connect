"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  BadgeCheck,
  EyeOff,
  Globe,
  LoaderCircle,
  RotateCcw,
  ShieldOff,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import type { Enums } from "@/types/database.generated";
import { transitionShopLifecycleAction } from "../shop-management-actions";
import type { ShopLifecycleAction } from "../lib/shop-management-validation";

interface ShopLifecycleControlsProps {
  shopId: string;
  shopName: string;
  publicationStatus: Enums<"publication_status">;
  verificationStatus: Enums<"verification_status">;
  compact?: boolean;
}

interface ActionDescriptor {
  action: ShopLifecycleAction;
  label: string;
  title: string;
  description: string;
  confirmLabel: string;
  variant: "default" | "outline" | "secondary" | "destructive";
  icon: React.ComponentType<{ className?: string }>;
}

function getAvailableActions(
  pub: Enums<"publication_status">,
  ver: Enums<"verification_status">
): ActionDescriptor[] {
  if (pub === "archived") {
    return [
      {
        action: "restore",
        label: "Restore to draft",
        title: "Restore archived shop?",
        description:
          "This returns the shop to a safe private draft state for review. It will not become publicly visible until you explicitly publish it again.",
        confirmLabel: "Restore to draft",
        variant: "default",
        icon: RotateCcw,
      },
    ];
  }

  const list: ActionDescriptor[] = [];

  if (ver !== "verified") {
    list.push({
      action: "verify",
      label: "Verify",
      title: "Verify this campus shop?",
      description:
        "Marks the listing as verified by an administrator. Verification is required before a shop can be published to the public campus directory.",
      confirmLabel: "Mark as verified",
      variant: "secondary",
      icon: BadgeCheck,
    });
  } else {
    list.push({
      action: "unverify",
      label: "Remove verification",
      title: "Remove shop verification?",
      description:
        pub === "published"
          ? "Removing verification will also immediately unpublish this shop back to private draft so an unverified listing is never shown publicly."
          : "Resets verification status back to unverified.",
      confirmLabel: "Remove verification",
      variant: "outline",
      icon: ShieldOff,
    });
  }

  if (pub === "published") {
    list.push({
      action: "unpublish",
      label: "Unpublish",
      title: "Unpublish this shop?",
      description:
        "Temporarily removes this shop from the public campus directory and homepage, moving it back to draft. Assigned shopkeepers retain access to prepare updates.",
      confirmLabel: "Unpublish to draft",
      variant: "outline",
      icon: EyeOff,
    });
  } else if (ver === "verified") {
    list.push({
      action: "publish",
      label: "Publish",
      title: "Publish shop publicly?",
      description:
        "Makes this verified shop discoverable to students and visitors across the homepage, Explore Shops directory, and its public profile page.",
      confirmLabel: "Publish shop",
      variant: "default",
      icon: Globe,
    });
  }

  list.push({
    action: "archive",
    label: "Archive",
    title: "Archive this shop?",
    description:
      "Removes the shop from public discovery, clears featured status, and suspends shopkeeper editing. All shopkeeper assignments, menus, prices, media, and audit records are safely preserved and can be restored later.",
    confirmLabel: "Archive shop",
    variant: "destructive",
    icon: Archive,
  });

  return list;
}

export function ShopLifecycleControls({
  shopId,
  shopName,
  publicationStatus,
  verificationStatus,
  compact = false,
}: ShopLifecycleControlsProps) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<ActionDescriptor | null>(null);
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const actions = getAvailableActions(publicationStatus, verificationStatus);

  async function handleConfirm() {
    if (!selected || busy) return;
    setBusy(true);
    try {
      const formData = new FormData();
      formData.set("shopId", shopId);
      formData.set("action", selected.action);
      if (note.trim()) formData.set("note", note.trim());

      const res = await transitionShopLifecycleAction(formData);
      if (!res.ok) {
        toast.error(res.error ?? "Unable to update shop status.");
        return;
      }

      toast.success(res.message ?? "Shop status updated.");
      setSelected(null);
      setNote("");
      router.refresh();
    } catch {
      toast.error("Unable to connect. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        {actions.map((item) => {
          const Icon = item.icon;
          // In compact table rows, hide secondary "Remove verification" to keep rows tidy
          if (compact && item.action === "unverify") return null;
          return (
            <Button
              key={item.action}
              type="button"
              size="sm"
              variant={item.variant}
              className={compact ? "h-7 px-2.5 text-xs" : "h-8 text-xs"}
              onClick={() => {
                setNote("");
                setSelected(item);
              }}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{item.label}</span>
            </Button>
          );
        })}
      </div>

      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setSelected(null);
            setNote("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{selected?.title}</DialogTitle>
            <DialogDescription>
              <span className="font-medium text-foreground">{shopName}</span> —{" "}
              {selected?.description}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5 py-2">
            <Label htmlFor={`lifecycle-note-${shopId}`} className="text-xs">
              Audit note (optional)
            </Label>
            <Textarea
              id={`lifecycle-note-${shopId}`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Record verification method, closure reason, or restoration notes..."
              disabled={busy}
            />
            <p className="text-[11px] text-muted-foreground">
              Recorded in the private administrative shop audit log.
            </p>
          </div>

          <DialogFooter className="gap-2">
            <DialogClose asChild>
              <Button type="button" variant="outline" size="sm" disabled={busy}>
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              size="sm"
              variant={
                selected?.variant === "destructive" ? "destructive" : "default"
              }
              disabled={busy}
              onClick={handleConfirm}
            >
              {busy ? (
                <>
                  <LoaderCircle
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  <span>Updating…</span>
                </>
              ) : (
                selected?.confirmLabel
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
