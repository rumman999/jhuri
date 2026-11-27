import type { Tx } from "@/lib/db";
import { WA_TEMPLATES, sendToCustomer } from "./channels";
import { audit, orderEvent, runtime } from "./core";
import { releaseStock } from "./orders";
import { rematchPending } from "./payments";
import { progressShipments } from "./shipping";

/**
 * Time-based automations, resolved lazily on read (and by the daily cron):
 * unpaid 24h → reminder (template outside window), 48h → release stock + cancel,
 * live claims expire, pending payments re-match, courier tracking advances.
 */
export async function runTimers(tx: Tx, shopId: string, baseUrl = "") {
  const rt = await runtime(tx, shopId);
  const now = rt.now;
  const out = { reminders: 0, cancelled: 0, claimsExpired: 0, delivered: 0 };

  await rematchPending(tx, shopId);

  const unpaid = await tx.query<{ id: string; order_no: string; created_at: Date; conversation_id: string | null; public_token: string; reminded: boolean }>(
    `select o.id, o.order_no, o.created_at, o.conversation_id, o.public_token,
            exists (select 1 from order_events e where e.order_id=o.id and e.kind='reminder') reminded
     from orders o where o.shop_id=$1 and o.status='awaiting_payment' and o.created_at < $2`,
    [shopId, new Date(+now - 24 * 3600000)],
  );
  for (const o of unpaid) {
    const age = +now - +new Date(o.created_at);
    if (age >= 48 * 3600000) {
      await tx.query("update orders set status='cancelled', cancel_reason='Unpaid for 48 hours' where id=$1", [o.id]);
      await releaseStock(tx, o.id);
      await orderEvent(tx, shopId, o.id, "cancelled", "Cancelled automatically: unpaid for 48 hours · stock released", "system", now);
      await audit(tx, shopId, { type: "system", id: "timer" }, "order.auto_cancelled", "order", o.id, { reason: "unpaid_48h" });
      out.cancelled++;
    } else if (!o.reminded && o.conversation_id) {
      const link = `${baseUrl}/o/${o.public_token}`;
      const r = await sendToCustomer(tx, {
        shopId, conversationId: o.conversation_id, kind: "reminder", template: "payment_reminder", now,
        body: WA_TEMPLATES.payment_reminder({ order_no: o.order_no, link }),
      });
      await orderEvent(tx, shopId, o.id, "reminder", r.status === "sent" ? (r.usedTemplate ? "Payment reminder sent (approved template, outside 24h window)" : "Payment reminder sent") : "Reminder blocked: Messenger window closed", "agent", now);
      out.reminders++;
    }
  }

  const claims = await tx.query<{ id: string; variant_id: string; qty: number }>(
    "select id, variant_id, qty from live_claims where shop_id=$1 and status='held' and expires_at < $2",
    [shopId, now],
  );
  for (const c of claims) {
    await tx.query("update live_claims set status='expired' where id=$1", [c.id]);
    await tx.query("select release_stock($1,$2)", [c.variant_id, c.qty]);
    out.claimsExpired++;
  }

  out.delivered = (await progressShipments(tx, shopId, now)).delivered;
  return out;
}
