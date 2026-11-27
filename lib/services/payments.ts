import type { Tx } from "@/lib/db";
import { decidePayment, type WalletTx } from "@/lib/domain/decisions";
import { formatTaka } from "@/lib/domain/text";
import { sendToCustomer } from "./channels";
import { audit, orderEvent, runtime, UserError, type Actor } from "./core";
import { suggestCourierEvent } from "./orders";

export interface SubmitPaymentInput {
  orderId: string;
  trxId: string;
  method?: "bkash" | "nagad" | null;
  claimedAmount?: number | null; // from a screenshot, if any
  screenshotUrl?: string | null;
  via: "text" | "screenshot";
  agentRunId?: string | null;
}

export interface SubmitPaymentResult {
  status: "verified" | "mismatch" | "duplicate" | "pending";
  reason: string;
  orderStatus: string;
}

/** Rule-based matching against received wallet transactions. Runs as service (public order page). */
export async function submitPayment(tx: Tx, input: SubmitPaymentInput): Promise<SubmitPaymentResult> {
  const [o] = await tx.query<{ id: string; shop_id: string; status: string; advance_due: number; order_no: string; conversation_id: string | null; ship_zone: string }>(
    "select id, shop_id, status, advance_due, order_no, conversation_id, ship_zone from orders where id=$1",
    [input.orderId],
  );
  if (!o) throw new UserError("Order not found", "not_found");
  if (o.status !== "awaiting_payment") return { status: "verified", reason: "Order is not waiting for payment", orderStatus: o.status };
  const rt = await runtime(tx, o.shop_id);
  const trx = input.trxId.toUpperCase().trim();
  const [w] = await tx.query<WalletTx>(
    "select id, method, trx_id, amount, matched_order_id from wallet_transactions where shop_id=$1 and trx_id=$2 order by received_at desc limit 1",
    [o.shop_id, trx],
  );
  const d = decidePayment({ orderId: o.id, due: o.advance_due, wallet: w ?? null, claimedAmount: input.claimedAmount });
  const method = w?.method ?? input.method ?? "bkash";
  const amount = w?.amount ?? input.claimedAmount ?? 0;
  const system: Actor = { type: "system", id: "payment-matcher" };

  // a payment already recorded for this TrxID and order is idempotent
  const [prev] = await tx.query<{ id: string; status: string }>("select id, status from payments where order_id=$1 and trx_id=$2", [o.id, trx]);
  if (prev && prev.status === d.status) return { status: d.status, reason: d.reason, orderStatus: o.status };

  const [p] = await tx.query<{ id: string }>(
    `insert into payments (shop_id, order_id, method, amount, trx_id, screenshot_url, status, verified_by, note)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    [o.shop_id, o.id, method, amount, trx, input.screenshotUrl ?? null, d.status, d.status === "verified" ? "rule" : null, d.reason],
  );
  const how = input.via === "screenshot" ? "screenshot" : "typed TrxID";
  await orderEvent(tx, o.shop_id, o.id, "payment_submitted", `Customer submitted ${how}`, "customer", rt.now, { trx_id: trx });

  if (d.status === "verified") {
    await tx.query("update wallet_transactions set matched_order_id=$1 where id=$2", [o.id, w!.id]);
    await tx.query("update orders set status='confirmed', confirmed_at=$2 where id=$1", [o.id, rt.now]);
    await orderEvent(tx, o.shop_id, o.id, "payment_verified", `${method === "bkash" ? "bKash" : "Nagad"} ${formatTaka(amount)} matched (exact TrxID + amount) — automatic`, "system", new Date(+rt.now + 1), { trx_id: trx, payment_id: p.id });
    await orderEvent(tx, o.shop_id, o.id, "confirmed", "Order confirmed", "system", new Date(+rt.now + 2));
    await audit(tx, o.shop_id, system, "payment.verified", "payment", p.id, { order_no: o.order_no, amount, decision: "auto" });
    await suggestCourierEvent(tx, o.shop_id, o.id, o.ship_zone as never, new Date(+rt.now + 3));
    if (o.conversation_id) {
      await sendToCustomer(tx, { shopId: o.shop_id, conversationId: o.conversation_id, kind: "payment_update", body: `পেমেন্ট পেয়েছি, ধন্যবাদ! অর্ডার ${o.order_no} কনফার্ম হয়েছে।`, now: new Date(+rt.now + 4) });
    }
    return { status: "verified", reason: d.reason, orderStatus: "confirmed" };
  }
  if (d.status === "mismatch" || d.status === "duplicate") {
    await tx.query("insert into approvals (shop_id, agent_run_id, action, reason, payload) values ($1,$2,$3,$4,$5)", [
      o.shop_id, input.agentRunId ?? null, d.status === "mismatch" ? "payment_mismatch" : "payment_duplicate", d.reason,
      JSON.stringify({ order_id: o.id, order_no: o.order_no, payment_id: p.id, trx_id: trx, received: w?.amount ?? null, due: o.advance_due }),
    ]);
    await orderEvent(tx, o.shop_id, o.id, `payment_${d.status}`, `${d.reason} — sent to Approvals`, "system", new Date(+rt.now + 1), { trx_id: trx });
    await audit(tx, o.shop_id, system, `payment.${d.status}`, "payment", p.id, { order_no: o.order_no, decision: "approval" });
  } else {
    await orderEvent(tx, o.shop_id, o.id, "payment_pending", "TrxID not in received transactions yet — will re-check automatically", "system", new Date(+rt.now + 1));
  }
  return { status: d.status, reason: d.reason, orderStatus: o.status };
}

/** Re-check pending payments when new wallet transactions arrive (lazy timer). */
export async function rematchPending(tx: Tx, shopId: string) {
  const rows = await tx.query<{ order_id: string; trx_id: string; id: string }>(
    `select p.id, p.order_id, p.trx_id from payments p join orders o on o.id=p.order_id
     where p.shop_id=$1 and p.status='pending' and o.status='awaiting_payment'
       and exists (select 1 from wallet_transactions w where w.shop_id=p.shop_id and w.trx_id=p.trx_id)`,
    [shopId],
  );
  for (const r of rows) {
    await tx.query("delete from payments where id=$1", [r.id]);
    await submitPayment(tx, { orderId: r.order_id, trxId: r.trx_id, via: "text" });
  }
}

/** Human decision on a payment approval. */
export async function decidePaymentApproval(tx: Tx, shopId: string, payload: { order_id: string; payment_id: string }, approve: boolean, actor: Actor) {
  const rt = await runtime(tx, shopId);
  const [o] = await tx.query<{ status: string; order_no: string; ship_zone: string }>("select status, order_no, ship_zone from orders where id=$1 and shop_id=$2", [payload.order_id, shopId]);
  if (!o) throw new UserError("Order not found");
  if (approve) {
    await tx.query("update payments set status='verified', verified_by='human' where id=$1", [payload.payment_id]);
    if (o.status === "awaiting_payment" || o.status === "draft") {
      await tx.query("update orders set status='confirmed', confirmed_at=$2 where id=$1", [payload.order_id, rt.now]);
      await orderEvent(tx, shopId, payload.order_id, "payment_verified", "Payment accepted by seller (manual review)", "user", rt.now);
      await orderEvent(tx, shopId, payload.order_id, "confirmed", "Order confirmed", "user", new Date(+rt.now + 1));
      await suggestCourierEvent(tx, shopId, payload.order_id, o.ship_zone as never, new Date(+rt.now + 2));
    }
  } else {
    await orderEvent(tx, shopId, payload.order_id, "payment_rejected", "Payment rejected by seller — customer asked to pay the correct amount", "user", rt.now);
  }
  await audit(tx, shopId, actor, approve ? "payment.approved" : "payment.rejected", "payment", payload.payment_id, { order_no: o.order_no });
}
