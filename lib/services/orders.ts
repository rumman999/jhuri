import type { Tx } from "@/lib/db";
import { chooseCourier, needsApprovalForOrder, riskScore, type CourierStats, type RiskResult } from "@/lib/domain/decisions";
import { detectDistrict, zoneForDistrict, type Zone } from "@/lib/domain/districts";
import { normalisePhone } from "@/lib/domain/phone";
import { formatTaka } from "@/lib/domain/text";
import { WA_TEMPLATES, sendToCustomer } from "./channels";
import { audit, orderEvent, runtime, UserError, type Actor } from "./core";

export type PaymentMode = "prepaid" | "cod" | "cod_advance";

export interface CreateOrderInput {
  shopId: string;
  actor: Actor;
  source: "chat" | "live" | "manual" | "reseller" | "comment";
  conversationId?: string | null;
  customer: { name: string; phone: string; address: string; district?: string | null };
  items: Array<{ variantId: string; qty: number; unitPrice?: number }>;
  paymentMode: PaymentMode;
  baseUrl: string;
  idempotencyKey?: string;
  resellerId?: string | null;
}

export interface CreateOrderResult {
  orderId: string;
  orderNo: string;
  token: string;
  status: string;
  total: number;
  advanceDue: number;
  approval: string | null;
  linkStatus: "sent" | "blocked_window" | "needs_approval" | "not_sent";
  link: string;
  risk: RiskResult;
  existing?: boolean;
}

export async function shopReturnRate(tx: Tx, shopId: string): Promise<number> {
  const [r] = await tx.query<{ d: number; r: number }>(
    "select count(*) filter (where status='delivered')::int d, count(*) filter (where status='returned')::int r from orders where shop_id=$1",
    [shopId],
  );
  return r.d + r.r ? r.r / (r.d + r.r) : 0;
}

export async function customerRisk(tx: Tx, shopId: string, c: { returns_count: number; unreachable_count: number; orders_count: number; address: string | null }, mode: PaymentMode, total: number) {
  return riskScore({
    shopReturnRate: await shopReturnRate(tx, shopId),
    customerReturns: c.returns_count,
    unreachableCount: c.unreachable_count,
    address: c.address,
    isFirstOrder: c.orders_count === 0,
    paymentMode: mode,
    orderTotal: total,
  });
}

export async function createOrder(tx: Tx, input: CreateOrderInput): Promise<CreateOrderResult> {
  const rt = await runtime(tx, input.shopId);
  const now = rt.now;
  if (input.idempotencyKey) {
    const [ex] = await tx.query<{ id: string; order_no: string; public_token: string; status: string; total: number; advance_due: number }>(
      "select id, order_no, public_token, status, total, advance_due from orders where idempotency_key = $1 and shop_id = $2",
      [input.idempotencyKey, input.shopId],
    );
    if (ex) {
      return { orderId: ex.id, orderNo: ex.order_no, token: ex.public_token, status: ex.status, total: ex.total, advanceDue: ex.advance_due, approval: null,
        linkStatus: "not_sent", link: `${input.baseUrl}/o/${ex.public_token}`, risk: riskScore({ shopReturnRate: 0, customerReturns: 0, unreachableCount: 0, address: "x", isFirstOrder: false, paymentMode: "prepaid", orderTotal: 0 }), existing: true };
    }
  }
  const phone = normalisePhone(input.customer.phone);
  if (!phone) throw new UserError("Phone number is not a valid Bangladeshi mobile number");
  if (!input.items.length) throw new UserError("Add at least one item");

  const loc = detectDistrict(input.customer.address) ?? (input.customer.district ? { district: input.customer.district, zone: zoneForDistrict(input.customer.district) } : null);
  const zone: Zone = loc?.zone ?? "outside_dhaka";
  const district = loc?.district ?? input.customer.district ?? null;

  // customer: upsert by phone within the shop
  let [cust] = await tx.query<{ id: string; returns_count: number; unreachable_count: number; orders_count: number; address: string | null }>(
    "select id, returns_count, unreachable_count, orders_count, address from customers where shop_id=$1 and phone_e164=$2 and anonymised_at is null limit 1",
    [input.shopId, phone],
  );
  if (!cust) {
    [cust] = await tx.query(
      "insert into customers (shop_id, name, phone_e164, address, district) values ($1,$2,$3,$4,$5) returning id, returns_count, unreachable_count, orders_count, address",
      [input.shopId, input.customer.name, phone, input.customer.address, district],
    );
    await tx.query("insert into consents (shop_id, customer_id, purpose, granted) values ($1,$2,'order_updates',true),($1,$2,'marketing',false)", [input.shopId, cust.id]);
  } else {
    await tx.query("update customers set name=$2, address=$3, district=coalesce($4,district) where id=$1", [cust.id, input.customer.name, input.customer.address, district]);
  }
  if (input.conversationId) await tx.query("update conversations set customer_id=$1 where id=$2 and customer_id is null", [cust.id, input.conversationId]);

  // prices come from the catalogue, never from the chat
  const lines: Array<{ variantId: string; qty: number; price: number; label: string }> = [];
  for (const it of input.items) {
    const [v] = await tx.query<{ price: number; code: string; color: string | null; size: string | null }>(
      "select v.price, p.code, v.color, v.size from variants v join products p on p.id=v.product_id where v.id=$1 and v.shop_id=$2",
      [it.variantId, input.shopId],
    );
    if (!v) throw new UserError("Product not found");
    const ok = await tx.query<{ ok: boolean }>("select reserve_stock($1,$2) ok", [it.variantId, it.qty]);
    if (!ok[0].ok) throw new UserError(`${v.code}${v.color ? " " + v.color : ""} is out of stock`, "out_of_stock");
    lines.push({ variantId: it.variantId, qty: it.qty, price: it.unitPrice ?? v.price, label: [v.code, v.color, v.size].filter(Boolean).join(" ") });
  }
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const fee = rt.fees[zone];
  const total = subtotal + fee;
  const advance = input.paymentMode === "prepaid" ? total : input.paymentMode === "cod_advance" ? fee : 0;
  const risk = await customerRisk(tx, input.shopId, cust, input.paymentMode, total);
  const approval = needsApprovalForOrder(total, risk, rt.autoBookLimit);
  const status = approval ? "draft" : advance > 0 ? "awaiting_payment" : "confirmed";

  const [o] = await tx.query<{ id: string; order_no: string; public_token: string }>(
    `insert into orders (shop_id, order_no, customer_id, conversation_id, reseller_id, source, status, payment_mode, subtotal, delivery_fee,
       total, advance_due, ship_name, ship_phone, ship_address, ship_district, ship_zone, idempotency_key, confirmed_at, created_at)
     values ($1, next_order_no(), $2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) returning id, order_no, public_token`,
    [input.shopId, cust.id, input.conversationId ?? null, input.resellerId ?? null, input.source, status, input.paymentMode, subtotal, fee, total, advance,
      input.customer.name, phone, input.customer.address, district, zone, input.idempotencyKey ?? null, status === "confirmed" ? now : null, now],
  );
  for (const l of lines) {
    await tx.query("insert into order_items (shop_id, order_id, variant_id, qty, unit_price) values ($1,$2,$3,$4,$5)", [input.shopId, o.id, l.variantId, l.qty, l.price]);
  }
  const actorKind = input.actor.type === "user" ? "user" : input.actor.type;
  await orderEvent(tx, input.shopId, o.id, "created", input.source === "chat" ? "Draft order created from chat" : "Order created", actorKind, now, { by: input.actor.id });
  await orderEvent(tx, input.shopId, o.id, "stock_reserved", `Stock reserved: ${lines.map((l) => `${l.label} ×${l.qty}`).join(", ")}`, "system", new Date(+now + 1));
  await audit(tx, input.shopId, input.actor, "order.created", "order", o.id, { order_no: o.order_no, total, status, payment_mode: input.paymentMode });
  await audit(tx, input.shopId, { type: "system", id: "stock" }, "stock.reserved", "order", o.id, { lines: lines.map((l) => ({ variant: l.variantId, qty: l.qty })) });

  const link = `${input.baseUrl}/o/${o.public_token}`;
  let linkStatus: CreateOrderResult["linkStatus"] = "not_sent";
  if (approval) {
    await tx.query("insert into approvals (shop_id, action, reason, payload) values ($1,$2,$3,$4)", [
      input.shopId, approval,
      approval === "high_value_order" ? `Order total ${formatTaka(total)} is above ${formatTaka(rt.autoBookLimit)}.` : `Risk score ${risk.score} (${risk.reasons.map((r) => r.detail).join("; ")}).`,
      JSON.stringify({ order_id: o.id, order_no: o.order_no, total, risk: risk.score }),
    ]);
    await orderEvent(tx, input.shopId, o.id, "approval_requested", approval === "high_value_order" ? "Order above ৳10,000 — waiting for your approval" : "High-risk customer — waiting for your approval", "system", new Date(+now + 2));
  } else if (input.conversationId) {
    const body = advance > 0
      ? `আপনার অর্ডার ${o.order_no} তৈরি হয়েছে। মোট ${formatTaka(total, "bn")}${input.paymentMode === "cod_advance" ? `, অগ্রিম ${formatTaka(advance, "bn")}` : ""}। এই লিংকে পেমেন্ট করুন: ${link}`
      : `আপনার অর্ডার ${o.order_no} কনফার্ম হয়েছে। মোট ${formatTaka(total, "bn")}, ডেলিভারিতে দেবেন। বিস্তারিত: ${link}`;
    const r = await sendToCustomer(tx, { shopId: input.shopId, conversationId: input.conversationId, kind: "order_link", body, template: "payment_reminder", now: new Date(+now + 3) });
    linkStatus = r.status;
    await orderEvent(tx, input.shopId, o.id, "link_sent",
      r.status === "sent" ? (r.usedTemplate ? "Order link sent with approved template (outside 24h window)" : "Order link sent in chat (inside 24h window)") : "Order link not sent: Messenger 24h window closed — share it by hand",
      "agent", new Date(+now + 3), { status: r.status });
  }
  if (status === "confirmed") await suggestCourierEvent(tx, input.shopId, o.id, zone, new Date(+now + 4));
  return { orderId: o.id, orderNo: o.order_no, token: o.public_token, status, total, advanceDue: advance, approval, linkStatus, link, risk };
}

export async function courierStats(tx: Tx, shopId: string): Promise<CourierStats[]> {
  return tx.query<CourierStats>(
    `select courier, count(*) filter (where status='delivered')::int delivered, count(*) filter (where status='returned')::int returned
     from shipments where shop_id=$1 group by courier`,
    [shopId],
  );
}

export async function suggestCourierEvent(tx: Tx, shopId: string, orderId: string, zone: Zone, at: Date) {
  const s = chooseCourier(zone, await courierStats(tx, shopId));
  await orderEvent(tx, shopId, orderId, "courier_suggested", `Suggested courier — ${s.reason}`, "agent", at, { courier: s.courier, fee: s.fee });
  return s;
}

const NEXT: Record<string, string[]> = {
  draft: ["awaiting_payment", "confirmed", "cancelled"],
  awaiting_payment: ["confirmed", "cancelled"],
  confirmed: ["packed", "shipped", "cancelled"],
  packed: ["shipped", "cancelled"],
  shipped: ["delivered", "returned"],
};

export function canTransition(from: string, to: string): boolean {
  return NEXT[from]?.includes(to) ?? false;
}

export async function releaseStock(tx: Tx, orderId: string) {
  const [o] = await tx.query<{ stock_released: boolean; status: string }>("select stock_released, status from orders where id=$1", [orderId]);
  if (!o || o.stock_released) return;
  for (const it of await tx.query<{ variant_id: string; qty: number }>("select variant_id, qty from order_items where order_id=$1", [orderId])) {
    await tx.query("select release_stock($1,$2)", [it.variant_id, it.qty]);
  }
  await tx.query("update orders set stock_released=true where id=$1", [orderId]);
}

export async function setStatus(tx: Tx, shopId: string, orderId: string, to: string, actor: Actor, opts: { reason?: string; at?: Date } = {}) {
  const [o] = await tx.query<{ status: string; order_no: string }>("select status, order_no from orders where id=$1 and shop_id=$2", [orderId, shopId]);
  if (!o) throw new UserError("Order not found", "not_found");
  if (!canTransition(o.status, to)) throw new UserError(`Cannot move from ${o.status} to ${to}`);
  const at = opts.at ?? (await runtime(tx, shopId)).now;
  // Cancelling after confirmation needs approval (approval matrix)
  if (to === "cancelled" && ["confirmed", "packed"].includes(o.status) && actor.type !== "system" && !opts.reason?.startsWith("approved:")) {
    await tx.query("insert into approvals (shop_id, action, reason, payload) values ($1,'cancel_after_confirm',$2,$3)", [
      shopId, `Cancel confirmed order ${o.order_no}: ${opts.reason ?? "no reason given"}`, JSON.stringify({ order_id: orderId, order_no: o.order_no }),
    ]);
    await orderEvent(tx, shopId, orderId, "approval_requested", "Cancellation after confirmation — waiting for approval", "system", at);
    return { pendingApproval: true };
  }
  await tx.query("update orders set status=$2, cancel_reason=coalesce($3, cancel_reason), confirmed_at = case when $2='confirmed' then $4 else confirmed_at end where id=$1",
    [orderId, to, to === "cancelled" ? opts.reason?.replace(/^approved:\s*/, "") ?? null : null, at]);
  if (to === "cancelled") await releaseStock(tx, orderId);
  await orderEvent(tx, shopId, orderId, to, to === "cancelled" ? `Cancelled${opts.reason ? ": " + opts.reason.replace(/^approved:\s*/, "") : ""}` : to[0].toUpperCase() + to.slice(1).replace("_", " "), actor.type, at);
  await audit(tx, shopId, actor, `order.${to}`, "order", orderId, { from: o.status, to });
  return { pendingApproval: false };
}

export { WA_TEMPLATES };
