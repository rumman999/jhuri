import { NextResponse } from "next/server";
import { fail, handle } from "@/lib/api";
import { getSellerCtx } from "@/lib/context";
import { asUser } from "@/lib/db";

/** Private uploads (payment screenshots): visible to members of the owning shop only (RLS). */
export const GET = handle(async (_req, { params }) => {
  const { id } = await params;
  const ctx = await getSellerCtx();
  if (!ctx || !/^[0-9a-f-]{36}$/.test(id)) return fail("Not found", 404);
  const [u] = await asUser(ctx.userId, (tx) => tx.query<{ mime: string; data: Buffer | Uint8Array | null; path: string }>("select mime, data, path from uploads where id=$1", [id]));
  if (!u) return fail("Not found", 404);
  if (!u.data) {
    const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/uploads/${u.path}`, { headers: { authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, apikey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "" } });
    if (!r.ok) return fail("Not found", 404);
    return new NextResponse(r.body, { headers: { "content-type": u.mime, "cache-control": "private, max-age=300" } });
  }
  return new NextResponse(Buffer.from(u.data), { headers: { "content-type": u.mime, "cache-control": "private, max-age=300" } });
});
