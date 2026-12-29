import sharp from "sharp";

export type ImagePurpose = "cover" | "gallery" | "menu" | "item" | "avatar" | "announcement";

const rules: Record<ImagePurpose, { inputBytes: number; maxEdge: number; quality: number }> = {
  cover: { inputBytes: 5 * 1024 * 1024, maxEdge: 1600, quality: 82 },
  gallery: { inputBytes: 5 * 1024 * 1024, maxEdge: 1600, quality: 82 },
  menu: { inputBytes: 8 * 1024 * 1024, maxEdge: 2400, quality: 88 },
  item: { inputBytes: 5 * 1024 * 1024, maxEdge: 1000, quality: 82 },
  announcement: { inputBytes: 5 * 1024 * 1024, maxEdge: 1600, quality: 82 },
  avatar: { inputBytes: 2 * 1024 * 1024, maxEdge: 512, quality: 82 },
};

const mimeByFormat = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;
const extensionByFormat = { jpeg: ["jpg", "jpeg"], png: ["png"], webp: ["webp"] } as const;
const MAX_PIXELS = 24_000_000;

function hasMagic(bytes: Buffer, format: keyof typeof mimeByFormat): boolean {
  if (format === "jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (format === "png") return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
}

/** Server-side decoding is the boundary; browser MIME and filename are hints only. */
export async function validateAndOptimizeImage(file: File, purpose: ImagePurpose): Promise<Buffer> {
  const rule = rules[purpose];
  if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > rule.inputBytes) throw new Error("Image exceeds its size limit or is empty.");
  const extension = file.name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length !== file.size) throw new Error("Image length changed during upload.");
  const declared = Object.entries(mimeByFormat).find(([, mime]) => mime === file.type)?.[0] as keyof typeof mimeByFormat | undefined;
  if (!declared || !extension || !(extensionByFormat[declared] as readonly string[]).includes(extension) || !hasMagic(bytes, declared)) {
    throw new Error("Image extension, MIME type and signature must agree.");
  }
  const decoder = sharp(bytes, { failOn: "error", limitInputPixels: MAX_PIXELS, animated: false });
  const metadata = await decoder.metadata();
  const format = metadata.format;
  if (format !== declared) throw new Error("Image signature and decoded content must agree.");
  if (!metadata.width || !metadata.height || metadata.width * metadata.height > MAX_PIXELS) throw new Error("Image dimensions exceed the limit.");
  const output = await decoder.rotate().resize({ width: rule.maxEdge, height: rule.maxEdge, fit: "inside", withoutEnlargement: true }).webp({ quality: rule.quality, effort: 4 }).toBuffer();
  if (output.length > 8 * 1024 * 1024) throw new Error("Optimized image exceeds the storage limit.");
  return output;
}

export function maxUploadBytes(purpose: ImagePurpose): number { return rules[purpose].inputBytes; }
