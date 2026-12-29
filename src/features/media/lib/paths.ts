export const IMAGE_BUCKET = "campus-images" as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function assertUuid(value: string): void {
  if (!UUID.test(value)) throw new Error("Invalid identifier.");
}

export function shopImagePath(shopId: string, kind: "cover" | "gallery" | "menu" | "item", itemId?: string): string {
  assertUuid(shopId);
  if (kind === "item") {
    if (!itemId) throw new Error("Catalogue item is required.");
    assertUuid(itemId);
    return `shops/${shopId}/items/${itemId}/${crypto.randomUUID()}.webp`;
  }
  if (itemId) throw new Error("Unexpected catalogue item.");
  const folder = kind === "menu" ? "menus" : kind;
  return `shops/${shopId}/${folder}/${crypto.randomUUID()}.webp`;
}

export function announcementImagePath(shopId: string, announcementId: string): string {
  assertUuid(shopId);
  assertUuid(announcementId);
  return `shops/${shopId}/announcements/${announcementId}/${crypto.randomUUID()}.webp`;
}

export function avatarImagePath(userId: string): string {
  assertUuid(userId);
  return `users/${userId}/avatar/${crypto.randomUUID()}.webp`;
}
