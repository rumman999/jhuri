"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { extractOrderFields, type Extraction } from "@/lib/agents/message";
import { draftPost, draftReply, explainDay, type BrandVoice } from "@/lib/agents/writers";
import { baseUrl, requireSeller, withShop, type SellerCtx } from "@/lib/context";
import { normalisePhone } from "@/lib/domain/phone";
import type { Lang } from "@/lib/domain/rules-extractor";
import { sendToCustomer } from "@/lib/services/channels";
import { audit, orderEvent, runtime, UserError } from "@/lib/services/core";
import { createOrder, setStatus } from "@/lib/services/orders";
import { decidePaymentApproval } from "@/lib/services/payments";
import { bookShipment, markReturned } from "@/lib/services/shipping";
import { runTimers } from "@/lib/services/timers";

export type ActionResult<T = unknown> = { ok: true; data: T } | { ok: false; error: string };

async function act<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    if ((e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw e;
    console.error("[action]", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

const team = () => requireSeller(["owner", "staff"]);
const actorOf = (ctx: SellerCtx) => ({ type: "user" as const, id: ctx.userId });
const Uuid = z.string().uuid();

async function dailyCap(ctx: SellerCtx) {
  return (await withShop(ctx, (tx) => runtime(tx, ctx.shop.id))).aiDailyCap;
}

// ---------------- inbox ----------------
export async function extractMessageAction(messageId: string): Promise<ActionResult<Extraction>> {
  return act(async () => {
    const ctx = await team();
    const id = Uuid.parse(messageId);
    const [m] = await withShop(ctx, (tx) => tx.query<{ body: string }>("select body from messages where id=$1 and shop_id=$2 and direction='in'", [id, ctx.shop.id]));
    if (!m) throw new UserError("Message not found");
    const ex = await extractOrderFields(ctx.shop.id, m.body, { aiOff: ctx.aiOff, dailyCap: await dailyCap(ctx) });
    await withShop(ctx, (tx) => tx.query("update messages set intent=$2, lang=$3 where id=$1", [id, ex.fields.intent, ex.fields.lang]));
    return ex;
  });
}

const CreateFromChat = z.object({
  conversationId: Uuid,
  variantId: Uuid,
  qty: z.number().int().min(1).max(20),
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(10).max(20),
  address: z.string().trim().min(4).max(300),
  district: z.string().trim().max(40).nullable().optional(),
  paymentMode: z.enum(["prepaid", "cod", "cod_advance"]),
  idempotencyKey: z.string().min(8).max(80),
});

export async function createOrderFromChatAction(input: z.infer<typeof CreateFromChat>) {
  return act(async () => {
    const ctx = await team();
    const b = CreateFromChat.parse(input);
    if (!normalisePhone(b.phone)) throw new UserError("Phone number is not valid");
    const url = await baseUrl();
    const r = await withShop(ctx, (tx) =>
      createOrder(tx, {
        shopId: ctx.shop.id, actor: actorOf(ctx), source: "chat", conversationId: b.conversationId,
        customer: { name: b.name, phone: b.phone, address: b.address, district: b.district ?? null },
        items: [{ variantId: b.variantId, qty: b.qty }], paymentMode: b.paymentMode, baseUrl: url, idempotencyKey: b.idempotencyKey,
      }),
    );
    revalidatePath("/app", "layout");
    return r;
  });
}

const ManualOrder = z.object({
  items: z.array(z.object({ variantId: Uuid, qty: z.number().int().min(1).max(50) })).min(1).max(10),
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(10).max(20),
  address: z.string().trim().min(4).max(300),
  paymentMode: z.enum(["prepaid", "cod", "cod_advance"]),
  idempotencyKey: z.string().min(8).max(80),
});

export async function createManualOrderAction(input: z.infer<typeof ManualOrder>) {
  return act(async () => {
    const ctx = await team();
    const b = ManualOrder.parse(input);
    const url = await baseUrl();
    const r = await withShop(ctx, (tx) =>
      createOrder(tx, { shopId: ctx.shop.id, actor: actorOf(ctx), source: "manual", customer: { name: b.name, phone: b.phone, address: b.address },
        items: b.items, paymentMode: b.paymentMode, baseUrl: url, idempotencyKey: b.idempotencyKey }),
    );
    revalidatePath("/app", "layout");
    return r;
  });
}

export async function suggestReplyAction(conversationId: string) {
  return act(async () => {
    const ctx = await team();
    const id = Uuid.parse(conversationId);
    const { msgs, facts } = await withShop(ctx, async (tx) => {
      const msgs = await tx.query<{ direction: string; body: string; lang: Lang | null }>(
        "select direction, body, lang from messages where conversation_id=$1 and shop_id=$2 order by created_at", [id, ctx.shop.id]);
      const rt = await runtime(tx, ctx.shop.id);
      const text = msgs.filter((m) => m.direction === "in").map((m) => m.body).join(" ");
      const codes = [...new Set((text.toUpperCase().match(/\b[A-Z]{2}-?\d{1,3}\b/g) ?? []).map((c) => c.replace(/^([A-Z]{2})-?/, "$1-")))];
      const facts: string[] = [`Delivery fee: inside Dhaka ৳${rt.fees.inside_dhaka}, sub-Dhaka ৳${rt.fees.sub_dhaka}, outside Dhaka ৳${rt.fees.outside_dhaka}`];
      for (const code of codes.slice(0, 3)) {
        const vs = await tx.query<{ title_en: string; color: string | null; size: string | null; price: number; available: number }>(
          "select p.title_en, v.color, v.size, v.price, (v.stock_qty - v.reserved_qty) available from products p join variants v on v.product_id=p.id where p.shop_id=$1 and p.code=$2",
          [ctx.shop.id, code]);
        facts.push(vs.length ? `${code} ${vs[0].title_en}: ${vs.map((v) => `${[v.color, v.size].filter(Boolean).join(" ") || "standard"} ৳${v.price} (${v.available > 0 ? v.available + " in stock" : "out of stock"})`).join("; ")}` : `${code}: no such product code`);
      }
      return { msgs, facts };
    });
    const lastIn = [...msgs].reverse().find((m) => m.direction === "in");
    return draftReply({
      shopId: ctx.shop.id, shopName: ctx.shop.name, voice: ctx.shop.brand_voice as BrandVoice, lang: lastIn?.lang ?? "banglish",
      conversation: msgs.map((m) => `${m.direction === "in" ? "Customer" : "Shop"}: ${m.body}`), facts, aiOff: ctx.aiOff, dailyCap: await dailyCap(ctx),
    });
  });
}

export async function sendReplyAction(conversationId: string, body: string, aiDraft: boolean) {
  return act(async () => {
    const ctx = await team();
    const id = Uuid.parse(conversationId);
    const text = z.string().trim().min(1).max(2000).parse(body);
    const r = await withShop(ctx, async (tx) => {
      const rt = await runtime(tx, ctx.shop.id);
      const res = await sendToCustomer(tx, { shopId: ctx.shop.id, conversationId: id, kind: "reply", body: text, now: rt.now, aiDraft });
      await audit(tx, ctx.shop.id, actorOf(ctx), "message.sent", "conversation", id, { status: res.status, ai_draft_sent_by_human: aiDraft });
      return res;
    });
    revalidatePath(`/app/inbox/${id}`);
    return r;
  });
}

// ---------------- orders ----------------
export async function setOrderStatusAction(orderId: string, to: string, reason?: string) {
  return act(async () => {
    const ctx = await team();
    const id = Uuid.parse(orderId);
    const status = z.enum(["confirmed", "packed", "cancelled"]).parse(to);
    const r = await withShop(ctx, (tx) => setStatus(tx, ctx.shop.id, id, status, actorOf(ctx), { reason: reason?.slice(0, 200) }));
    revalidatePath("/app", "layout");
    return r;
  });
}

export async function bookShipmentAction(orderId: string, courier?: string) {
  return act(async () => {
    const ctx = await team();
    const id = Uuid.parse(orderId);
    const c = courier ? z.enum(["pathao", "steadfast", "redx"]).parse(courier) : undefined;
    const r = await withShop(ctx, (tx) => bookShipment(tx, ctx.shop.id, id, actorOf(ctx), c));
    revalidatePath("/app", "layout");
    return r;
  });
}

export async function markReturnedAction(orderId: string) {
  return act(async () => {
    const ctx = await team();
    await withShop(ctx, (tx) => markReturned(tx, ctx.shop.id, Uuid.parse(orderId), actorOf(ctx)));
    revalidatePath("/app", "layout");
    return true;
  });
}

// ---------------- approvals ----------------
export async function decideApprovalAction(approvalId: string, approve: boolean) {
  return act(async () => {
    const ctx = await team();
    const id = Uuid.parse(approvalId);
    await withShop(ctx, async (tx) => {
      const [a] = await tx.query<{ action: string; status: string; payload: Record<string, string> }>(
        "select action, status, payload from approvals where id=$1 and shop_id=$2", [id, ctx.shop.id]);
      if (!a) throw new UserError("Approval not found");
      if (a.status !== "pending") throw new UserError("Already decided");
      if (a.action === "payout" && ctx.role !== "owner") throw new UserError("Only the owner can approve payouts");
      const rt = await runtime(tx, ctx.shop.id);
      if (a.action === "payment_mismatch" || a.action === "payment_duplicate") {
        await decidePaymentApproval(tx, ctx.shop.id, { order_id: a.payload.order_id, payment_id: a.payload.payment_id }, approve, actorOf(ctx));
      } else if (a.action === "high_value_order" || a.action === "high_risk") {
        const [o] = await tx.query<{ advance_due: number; status: string }>("select advance_due, status from orders where id=$1", [a.payload.order_id]);
        if (o?.status === "draft") {
          if (approve) {
            const to = o.advance_due > 0 ? "awaiting_payment" : "confirmed";
            await tx.query("update orders set status=$2 where id=$1", [a.payload.order_id, to]);
            await orderEvent(tx, ctx.shop.id, a.payload.order_id, "approved", "Approved by seller", "user", rt.now);
          } else await setStatus(tx, ctx.shop.id, a.payload.order_id, "cancelled", { type: "system", id: ctx.userId }, { reason: "approved: rejected by seller" });
        }
      } else if (a.action === "cancel_after_confirm" && approve) {
        await setStatus(tx, ctx.shop.id, a.payload.order_id, "cancelled", actorOf(ctx), { reason: "approved: cancellation approved" });
      } else if (a.action === "payout" && approve) {
        const p = a.payload as unknown as { reseller_id: string; amount: number };
        await tx.query("insert into commission_ledger (shop_id, reseller_id, amount, type) values ($1,$2,$3,'paid')", [ctx.shop.id, p.reseller_id, p.amount]);
      }
      await tx.query("update approvals set status=$2, decided_by=$3, decided_at=$4 where id=$1", [id, approve ? "approved" : "rejected", ctx.userId, rt.now]);
      await audit(tx, ctx.shop.id, actorOf(ctx), `approval.${approve ? "approved" : "rejected"}`, "approval", id, { action: a.action });
    });
    revalidatePath("/app", "layout");
    return true;
  });
}

// ---------------- AI writers ----------------
export async function explainDayAction() {
  return act(async () => {
    const ctx = await team();
    const n = await withShop(ctx, async (tx) => {
      const rt = await runtime(tx, ctx.shop.id);
      const [r] = await tx.query<{ orders_today: number; sales_today: number; sales7: number; sales_prev7: number; awaiting: number; to_ship: number; returns30: number; delivered30: number }>(
        `select count(*) filter (where created_at > $2::timestamptz - interval '1 day' and status not in ('cancelled','draft'))::int orders_today,
                coalesce(sum(total) filter (where created_at > $2::timestamptz - interval '1 day' and status not in ('cancelled','draft')),0)::bigint sales_today,
                coalesce(sum(total) filter (where created_at > $2::timestamptz - interval '7 days' and status not in ('cancelled','draft')),0)::bigint sales7,
                coalesce(sum(total) filter (where created_at between $2::timestamptz - interval '14 days' and $2::timestamptz - interval '7 days' and status not in ('cancelled','draft')),0)::bigint sales_prev7,
                count(*) filter (where status='awaiting_payment')::int awaiting,
                count(*) filter (where status in ('confirmed','packed'))::int to_ship,
                count(*) filter (where status='returned' and created_at > $2::timestamptz - interval '30 days')::int returns30,
                count(*) filter (where status='delivered' and created_at > $2::timestamptz - interval '30 days')::int delivered30
         from orders where shop_id=$1`, [ctx.shop.id, rt.now]);
      const low = await tx.query<{ label: string }>(
        "select p.code || coalesce(' ' || v.color,'') || coalesce(' ' || v.size,'') label from variants v join products p on p.id=v.product_id where v.shop_id=$1 and v.stock_qty - v.reserved_qty <= v.low_stock_at limit 5", [ctx.shop.id]);
      return { ordersToday: r.orders_today, salesToday: Number(r.sales_today), sales7: Number(r.sales7), salesPrev7: Number(r.sales_prev7), awaitingPayment: r.awaiting, toShip: r.to_ship, lowStock: low.map((l) => l.label), returns30: r.returns30, delivered30: r.delivered30 };
    });
    return explainDay(ctx.shop.id, n, { aiOff: ctx.aiOff, dailyCap: await dailyCap(ctx) });
  });
}

export async function draftPostAction(productId: string, lang: string) {
  return act(async () => {
    const ctx = await team();
    const id = Uuid.parse(productId);
    const l = z.enum(["bn", "en", "banglish"]).parse(lang);
    const p = await withShop(ctx, async (tx) => {
      const [p] = await tx.query<{ code: string; title_bn: string; title_en: string; price: number; category: string }>("select code, title_bn, title_en, price, category from products where id=$1 and shop_id=$2", [id, ctx.shop.id]);
      if (!p) throw new UserError("Product not found");
      const vs = await tx.query<{ color: string | null; size: string | null }>("select color, size from variants where product_id=$1 and stock_qty - reserved_qty > 0", [id]);
      return { ...p, colors: [...new Set(vs.map((v) => v.color).filter(Boolean))] as string[], sizes: [...new Set(vs.map((v) => v.size).filter(Boolean))] as string[] };
    });
    const d = await draftPost({ shopId: ctx.shop.id, shopName: ctx.shop.name, voice: ctx.shop.brand_voice as BrandVoice, lang: l, product: p, aiOff: ctx.aiOff, dailyCap: await dailyCap(ctx) });
    const [row] = await withShop(ctx, (tx) => tx.query<{ id: string }>(
      "insert into posts (shop_id, product_id, lang, caption, hashtags, status, ai_draft) values ($1,$2,$3,$4,$5,'draft',true) returning id",
      [ctx.shop.id, id, l, d.caption, d.hashtags]));
    revalidatePath("/app/posts");
    return { ...d, postId: row.id };
  });
}

export async function savePostAction(postId: string, caption: string, hashtags: string[]) {
  return act(async () => {
    const ctx = await team();
    const id = Uuid.parse(postId);
    const c = z.string().trim().min(2).max(2000).parse(caption);
    const h = z.array(z.string().max(40)).max(10).parse(hashtags);
    await withShop(ctx, (tx) => tx.query("update posts set caption=$2, hashtags=$3, status='edited', ai_draft=false where id=$1 and shop_id=$4", [id, c, h, ctx.shop.id]));
    revalidatePath("/app/posts");
    return true;
  });
}

// ---------------- demo controls ----------------
export async function fastForwardAction(hours: number) {
  return act(async () => {
    const ctx = await team();
    if (!ctx.shop.is_demo) throw new UserError("Time travel only works in demo shops");
    const h = z.number().int().min(1).max(24 * 7).parse(hours);
    const url = await baseUrl();
    const { asService } = await import("@/lib/db");
    // owner-only table: the demo clock is changed by the service role, scoped to this demo shop
    await asService((tx) => tx.query("update shop_settings set clock_offset_seconds = clock_offset_seconds + $2 where shop_id=$1", [ctx.shop.id, h * 3600]));
    const r = await withShop(ctx, async (tx) => {
      await audit(tx, ctx.shop.id, actorOf(ctx), "demo.fast_forward", "shop", ctx.shop.id, { hours: h });
      return runTimers(tx, ctx.shop.id, url);
    });
    revalidatePath("/app", "layout");
    return r;
  });
}

export async function setAiOffAction(off: boolean) {
  return act(async () => {
    const ctx = await team();
    if (!ctx.shop.is_demo) throw new UserError("Only available in demo shops");
    (await cookies()).set("jh_ai_off", off ? "1" : "0", { path: "/", sameSite: "lax", httpOnly: true });
    return off;
  });
}

export async function switchShopAction(shopId: string) {
  return act(async () => {
    const ctx = await requireSeller();
    const id = Uuid.parse(shopId);
    if (!ctx.shops.some((s) => s.id === id)) throw new UserError("Not a member of that shop");
    (await cookies()).set("jh_shop", id, { path: "/", sameSite: "lax", httpOnly: true });
    revalidatePath("/app", "layout");
    return true;
  });
}

// ---------------- read model for the demo's seller panel ----------------
export async function orderSnapshotAction(orderId: string) {
  return act(async () => {
    const ctx = await requireSeller();
    const id = Uuid.parse(orderId);
    return withShop(ctx, async (tx) => {
      const [o] = await tx.query<{ order_no: string; status: string; total: number; advance_due: number; public_token: string }>(
        "select order_no, status, total, advance_due, public_token from orders where id=$1", [id]);
      if (!o) throw new UserError("Order not found");
      const events = await tx.query<{ kind: string; label: string; actor_type: string; created_at: Date; meta: Record<string, unknown> }>(
        "select kind, label, actor_type, created_at, meta from order_events where order_id=$1 order by created_at, id", [id]);
      const [ship] = await tx.query<{ courier: string; tracking_no: string; status: string }>("select courier, tracking_no, status from shipments where order_id=$1 limit 1", [id]);
      const sug = [...events].reverse().find((e) => e.kind === "courier_suggested");
      return { ...o, events, shipment: ship ?? null, suggestion: sug ? { courier: String(sug.meta.courier), reason: sug.label.replace(/^Suggested courier — /, "") } : null };
    });
  });
}
