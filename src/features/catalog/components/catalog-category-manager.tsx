"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  FolderPlus,
  LoaderCircle,
  Pencil,
  RotateCcw,
  Save,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createCatalogCategoryAction,
  toggleCatalogCategoryArchiveAction,
  updateCatalogCategoryAction,
} from "../catalog-actions";
import type { CatalogWorkspaceCategory } from "../lib/catalog-server";

interface CatalogCategoryManagerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shopId: string;
  categories: CatalogWorkspaceCategory[];
  placeholder: string;
}

export function CatalogCategoryManager({
  open,
  onOpenChange,
  shopId,
  categories,
  placeholder,
}: CatalogCategoryManagerProps) {
  const router = useRouter();
  const [newName, setNewName] = React.useState("");
  const [newDesc, setNewDesc] = React.useState("");
  const [newOrder, setNewOrder] = React.useState(String(categories.length));
  const [busy, setBusy] = React.useState(false);

  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editDesc, setEditDesc] = React.useState("");
  const [editOrder, setEditOrder] = React.useState("0");

  const [confirmTarget, setConfirmTarget] =
    React.useState<CatalogWorkspaceCategory | null>(null);

  React.useEffect(() => {
    setNewOrder(String(categories.length));
  }, [categories.length]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("shopId", shopId);
      fd.set("name", newName);
      fd.set("description", newDesc);
      fd.set("sortOrder", newOrder);
      const res = await createCatalogCategoryAction(fd);
      if (!res.ok) {
        toast.error(res.error ?? "Unable to create category.");
        return;
      }
      toast.success(res.message ?? "Category created.");
      setNewName("");
      setNewDesc("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  function startEdit(cat: CatalogWorkspaceCategory) {
    setEditingId(cat.id);
    setEditName(cat.name);
    setEditDesc(cat.description ?? "");
    setEditOrder(String(cat.sortOrder));
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingId || busy) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("shopId", shopId);
      fd.set("categoryId", editingId);
      fd.set("name", editName);
      fd.set("description", editDesc);
      fd.set("sortOrder", editOrder);
      const res = await updateCatalogCategoryAction(fd);
      if (!res.ok) {
        toast.error(res.error ?? "Unable to update category.");
        return;
      }
      toast.success(res.message ?? "Category updated.");
      setEditingId(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmToggle() {
    if (!confirmTarget || busy) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("shopId", shopId);
      fd.set("categoryId", confirmTarget.id);
      fd.set("isActive", confirmTarget.isActive ? "false" : "true");
      const res = await toggleCatalogCategoryArchiveAction(fd);
      if (!res.ok) {
        toast.error(res.error ?? "Unable to update category status.");
        return;
      }
      toast.success(res.message ?? "Category status updated.");
      setConfirmTarget(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Manage Catalogue Categories</DialogTitle>
            <DialogDescription>
              Each shop maintains its own independent categories. Categories
              containing active items cannot be archived until those items are
              moved or archived.
            </DialogDescription>
          </DialogHeader>

          {/* Create category form */}
          <form
            onSubmit={handleCreate}
            className="space-y-3 rounded-lg border border-border bg-secondary/25 p-4"
          >
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <FolderPlus className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Add new category</span>
            </p>
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="space-y-1 sm:col-span-5">
                <Label htmlFor="cat-new-name" className="text-xs">
                  Category name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="cat-new-name"
                  required
                  maxLength={80}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={placeholder}
                  disabled={busy}
                />
              </div>
              <div className="space-y-1 sm:col-span-5">
                <Label htmlFor="cat-new-desc" className="text-xs">
                  Description (optional)
                </Label>
                <Input
                  id="cat-new-desc"
                  maxLength={240}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Short section subtitle"
                  disabled={busy}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="cat-new-order" className="text-xs">
                  Order
                </Label>
                <Input
                  id="cat-new-order"
                  type="number"
                  min={0}
                  max={9999}
                  value={newOrder}
                  onChange={(e) => setNewOrder(e.target.value)}
                  disabled={busy}
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={busy || !newName.trim()}>
                {busy ? (
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Add category</span>
              </Button>
            </div>
          </form>

          {/* Existing categories list */}
          <div className="space-y-2.5 pt-2">
            {categories.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                No categories created yet. Add your first category above before
                adding items.
              </p>
            ) : (
              categories.map((cat) => (
                <div
                  key={cat.id}
                  className="rounded-lg border border-border bg-card p-3.5"
                >
                  {editingId === cat.id ? (
                    <form onSubmit={handleSaveEdit} className="space-y-3">
                      <div className="grid gap-3 sm:grid-cols-12">
                        <div className="space-y-1 sm:col-span-5">
                          <Label className="text-xs">Name</Label>
                          <Input
                            required
                            maxLength={80}
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            disabled={busy}
                          />
                        </div>
                        <div className="space-y-1 sm:col-span-5">
                          <Label className="text-xs">Description</Label>
                          <Input
                            maxLength={240}
                            value={editDesc}
                            onChange={(e) => setEditDesc(e.target.value)}
                            disabled={busy}
                          />
                        </div>
                        <div className="space-y-1 sm:col-span-2">
                          <Label className="text-xs">Order</Label>
                          <Input
                            type="number"
                            min={0}
                            max={9999}
                            value={editOrder}
                            onChange={(e) => setEditOrder(e.target.value)}
                            disabled={busy}
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setEditingId(null)}
                          disabled={busy}
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Cancel</span>
                        </Button>
                        <Button type="submit" size="sm" disabled={busy}>
                          <Save className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Save</span>
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-foreground">
                            {cat.name}
                          </span>
                          <Badge variant={cat.isActive ? "success" : "secondary"}>
                            {cat.isActive ? "Active" : "Archived"}
                          </Badge>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            Order {cat.sortOrder} · {cat.activeItemCount} active /{" "}
                            {cat.totalItemCount} total
                          </span>
                        </div>
                        {cat.description && (
                          <p className="text-xs text-muted-foreground">
                            {cat.description}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => startEdit(cat)}
                          disabled={busy}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </Button>
                        {cat.isActive ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2.5 text-xs text-destructive hover:text-destructive"
                            disabled={busy || cat.activeItemCount > 0}
                            title={
                              cat.activeItemCount > 0
                                ? "Move or archive active items in this category first"
                                : "Archive unused category"
                            }
                            onClick={() => setConfirmTarget(cat)}
                          >
                            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Archive</span>
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="h-7 px-2.5 text-xs"
                            disabled={busy}
                            onClick={() => setConfirmTarget(cat)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Restore</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" size="sm">
                Done
              </Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Archive / Restore confirmation */}
      <Dialog
        open={Boolean(confirmTarget)}
        onOpenChange={(o) => !o && !busy && setConfirmTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {confirmTarget?.isActive
                ? "Archive catalogue category?"
                : "Restore catalogue category?"}
            </DialogTitle>
            <DialogDescription>
              {confirmTarget?.isActive
                ? `Archive "${confirmTarget.name}"? It will be hidden from the public catalogue while preserving historical records. You can restore it anytime.`
                : `Restore "${confirmTarget?.name}" so it can be used for active catalogue items again?`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <DialogClose asChild>
              <Button type="button" variant="outline" size="sm" disabled={busy}>
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              size="sm"
              variant={confirmTarget?.isActive ? "destructive" : "default"}
              disabled={busy}
              onClick={handleConfirmToggle}
            >
              {busy
                ? "Updating…"
                : confirmTarget?.isActive
                  ? "Archive category"
                  : "Restore category"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
