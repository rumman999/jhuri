import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { currentUserId } from "@/lib/auth/session";
import { asService, asUser, type Tx } from "@/lib/db";

export type Role = "owner" | "staff" | "reseller";

export interface ShopRow {
  id: string;
  name: string;
  slug: string;
  district: string;
  is_demo: boolean;
  brand_voice: Record<string, unknown>;
}

export interface SellerCtx {
  userId: string;
  name: string;
  isPlatformAdmin: boolean;
  role: Role;
  shop: ShopRow;
  shops: Array<ShopRow & { role: Role }>;
  aiOff: boolean;
}

export const getSellerCtx = cache(async (): Promise<SellerCtx | null> => {
  const userId = await currentUserId();
  if (!userId) return null;
  const rows = await asUser(userId, (tx) =>
    tx.query<ShopRow & { role: Role; full_name: string; is_platform_admin: boolean }>(
      `select s.id, s.name, s.slug, s.district, s.is_demo, s.brand_voice, m.role, p.full_name, p.is_platform_admin
       from shop_members m join shops s on s.id = m.shop_id join profiles p on p.id = m.user_id
       where m.user_id = $1 order by s.created_at`,
      [userId],
    ),
  );
  const store = await cookies();
  if (!rows.length) {
    const [p] = await asUser(userId, (tx) => tx.query<{ full_name: string; is_platform_admin: boolean }>("select full_name, is_platform_admin from profiles where id=$1", [userId]));
    if (!p) return null;
    return { userId, name: p.full_name, isPlatformAdmin: p.is_platform_admin, role: "staff", shop: null as never, shops: [], aiOff: false };
  }
  const wanted = store.get("jh_shop")?.value;
  const cur = rows.find((r) => r.id === wanted) ?? rows[0];
  const { role, full_name, is_platform_admin, ...shop } = cur;
  return {
    userId,
    name: full_name,
    isPlatformAdmin: is_platform_admin,
    role,
    shop,
    shops: rows.map(({ full_name: _f, is_platform_admin: _a, ...s }) => s),
    aiOff: shop.is_demo && store.get("jh_ai_off")?.value === "1",
  };
});

/** For seller pages: redirects to /login when signed out; to /app when the role is not allowed. */
export async function requireSeller(roles: Role[] = ["owner", "staff", "reseller"]): Promise<SellerCtx> {
  const ctx = await getSellerCtx();
  if (!ctx) redirect("/login?next=/app");
  if (!ctx.shop) redirect("/login?error=no_shop");
  if (!roles.includes(ctx.role)) redirect("/app");
  return ctx;
}

export function withShop<T>(ctx: SellerCtx, fn: (tx: Tx) => Promise<T>) {
  return asUser(ctx.userId, fn);
}

export async function baseUrl(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export { asService };
