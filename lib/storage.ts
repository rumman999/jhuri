import "server-only";
import crypto from "node:crypto";
import { asService } from "@/lib/db";

export const ALLOWED_IMAGE = ["image/png", "image/jpeg", "image/webp"] as const;
export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;

/** Checks magic bytes, not just the declared type. */
export function sniffImage(buf: Uint8Array): (typeof ALLOWED_IMAGE)[number] | null {
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45) return "image/webp";
  return null;
}

/**
 * Stores a private upload. Supabase Storage (private bucket "uploads") when configured;
 * otherwise in the uploads table. Returns an app path served only to shop members.
 */
export async function putUpload(shopId: string, bytes: Uint8Array, mime: string): Promise<string> {
  const id = crypto.randomUUID();
  const path = `${shopId}/${id}`;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  let stored = false;
  if (url && key) {
    const r = await fetch(`${url}/storage/v1/object/uploads/${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, apikey: key, "content-type": mime, "x-upsert": "false" },
      body: Buffer.from(bytes),
    });
    stored = r.ok;
    if (!r.ok) console.warn("[storage] Supabase upload failed, falling back to DB", r.status);
  }
  await asService((tx) =>
    tx.query("insert into uploads (id, shop_id, path, mime, bytes, data) values ($1,$2,$3,$4,$5,$6)", [
      id, shopId, path, mime, bytes.length, stored ? null : Buffer.from(bytes),
    ]),
  );
  return `/api/uploads/${id}`;
}
