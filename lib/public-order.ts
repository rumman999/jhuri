import "server-only";
import { z } from "zod";
import type { Tx } from "@/lib/db";
import { maskPhone } from "@/lib/domain/text";
import { UserError } from "@/lib/services/core";

export const Token = z.string().uuid();

export interface PublicOrder {
  token: string;
  orderNo: string;
  shopName: string;
  status: string;
  paymentMode: string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  advanceDue: number;
  name: string;
  phoneMasked: string;
  district: string | null;
  zone: string | null;
  items: Array<{ label: string; qty: number; unitPrice: number }>;
  payNumber: string | null;
  payments: Array<{ status: string; method: string; amount: number; trxMasked: string }>;
  shipment: { courier: string; trackingNo: string; status: string; events: Array<{ status: string; at: string; note: string }> } | null;
  orderUpdatesConsent: boolean;
  marketingConsent: boolean;
  isDemo: boolean;
}

/** Everything the customer may see — no internal IDs, phone masked. */
export async function loadPublicOrder(tx: Tx, token: string): Promise<PublicOrder & { orderId: string; shopId: string; customerId: string | null }> {
  const t = Token.safeParse(token);
  if (!t.success) throw new UserError("Order not found", "not_found");
  const [o] = await tx.query<{
    id: string; shop_id: string; order_no: string; status: string; payment_mode: string; subtotal: number; delivery_fee: number; total: number;
    advance_due: number; ship_name: string; ship_phone: string; ship_district: string | null; ship_zone: string | null; customer_id: string | null;
    shop_name: string; is_demo: boolean; bkash: string | null;
  }>(
    `select o.id, o.shop_id, o.order_no, o.status, o.payment_mode, o.subtotal, o.delivery_fee, o.total, o.advance_due, o.ship_name, o.ship_phone,
            o.ship_district, o.ship_zone, o.customer_id, s.name shop_name, s.is_demo, st.bkash_number bkash
     from orders o join shops s on s.id=o.shop_id left join shop_settings st on st.shop_id=o.shop_id where o.public_token=$1`,
    [t.data],
  );
  if (!o) throw new UserError("Order not found", "not_found");
  const items = await tx.query<{ code: string; title_en: string; color: string | null; size: string | null; qty: number; unit_price: number }>(
    "select p.code, p.title_en, v.color, v.size, i.qty, i.unit_price from order_items i join variants v on v.id=i.variant_id join products p on p.id=v.product_id where i.order_id=$1",
    [o.id],
  );
  const pays = await tx.query<{ status: string; method: string; amount: number; trx_id: string | null }>(
    "select status, method, amount, trx_id from payments where order_id=$1 order by created_at", [o.id]);
  const [sh] = await tx.query<{ courier: string; tracking_no: string; status: string; events: PublicOrder["shipment"] extends infer S ? S extends { events: infer E } ? E : never : never }>(
    "select courier, tracking_no, status, events from shipments where order_id=$1 order by created_at desc limit 1", [o.id]);
  const consents = o.customer_id
    ? await tx.query<{ purpose: string; granted: boolean }>("select purpose, granted from consents where customer_id=$1", [o.customer_id])
    : [];
  return {
    orderId: o.id, shopId: o.shop_id, customerId: o.customer_id,
    token: t.data, orderNo: o.order_no, shopName: o.shop_name, status: o.status, paymentMode: o.payment_mode,
    subtotal: o.subtotal, deliveryFee: o.delivery_fee, total: o.total, advanceDue: o.advance_due,
    name: o.ship_name, phoneMasked: maskPhone(o.ship_phone), district: o.ship_district, zone: o.ship_zone,
    items: items.map((i) => ({ label: `${i.code} ${i.title_en}${i.color ? " · " + i.color : ""}${i.size ? " · " + i.size : ""}`, qty: i.qty, unitPrice: i.unit_price })),
    payNumber: o.bkash ? o.bkash.replace(/^\+88/, "") : null, // the shop's own receiving number is public
    payments: pays.map((p) => ({ status: p.status, method: p.method, amount: p.amount, trxMasked: p.trx_id ? p.trx_id.slice(0, 3) + "•••" + p.trx_id.slice(-2) : "" })),
    shipment: sh ? { courier: sh.courier, trackingNo: sh.tracking_no, status: sh.status, events: sh.events } : null,
    orderUpdatesConsent: consents.find((c) => c.purpose === "order_updates")?.granted ?? false,
    marketingConsent: consents.find((c) => c.purpose === "marketing")?.granted ?? false,
    isDemo: o.is_demo,
  };
}

export function toPublic(o: Awaited<ReturnType<typeof loadPublicOrder>>): PublicOrder {
  const { orderId: _o, shopId: _s, customerId: _c, ...pub } = o;
  return pub;
}
