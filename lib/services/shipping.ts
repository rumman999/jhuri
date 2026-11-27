import type { Tx } from "@/lib/db";
import { chooseCourier, COURIER_FEES, type Courier } from "@/lib/domain/decisions";
import type { Zone } from "@/lib/domain/districts";
import { WA_TEMPLATES, sendToCustomer, simulateCourierBooking } from "./channels";
import { audit, orderEvent, runtime, UserError, type Actor } from "./core";
import { courierStats } from "./orders";

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export async function bookShipment(tx: Tx, shopId: string, orderId: string, actor: Actor, courier?: Courier) {
  const rt = await runtime(tx, shopId);
  const [o] = await tx.query<{ status: string; order_no: string; ship_zone: Zone; total: number; advance_due: number; conversation_id: string | null }>(
    "select status, order_no, ship_zone, total, advance_due, conversation_id from orders where id=$1 and shop_id=$2",
    [orderId, shopId],
  );
  if (!o) throw new UserError("Order not found", "not_found");
  if (!["confirmed", "packed"].includes(o.status)) throw new UserError("Only confirmed or packed orders can be booked");
  const choice = chooseCourier(o.ship_zone, await courierStats(tx, shopId));
  const c = courier ?? choice.courier;
  const { trackingNo } = simulateCourierBooking(c);
  const fee = COURIER_FEES[c][o.ship_zone];
  const events = [{ status: "booked", at: rt.now.toISOString(), note: `Booked with ${cap(c)}` }];
  await tx.query(
    "insert into shipments (shop_id, order_id, courier, tracking_no, zone, fee, cod_amount, status, events, booked_at) values ($1,$2,$3,$4,$5,$6,$7,'booked',$8,$9)",
    [shopId, orderId, c, trackingNo, o.ship_zone, fee, o.total - o.advance_due, JSON.stringify(events), rt.now],
  );
  // held units leave the shelf on dispatch
  for (const it of await tx.query<{ variant_id: string; qty: number }>("select variant_id, qty from order_items where order_id=$1", [orderId])) {
    await tx.query("select commit_stock($1,$2)", [it.variant_id, it.qty]);
  }
  await tx.query("update orders set status='shipped', stock_released=true where id=$1", [orderId]);
  if (o.status === "confirmed") await orderEvent(tx, shopId, orderId, "packed", "Packed", actor.type, rt.now);
  await orderEvent(tx, shopId, orderId, "shipped", `Booked with ${cap(c)} · tracking ${trackingNo}`, actor.type, new Date(+rt.now + 1), { courier: c, tracking_no: trackingNo });
  await audit(tx, shopId, actor, "shipment.booked", "order", orderId, { courier: c, tracking_no: trackingNo, fee, auto: actor.type !== "user" });
  if (o.conversation_id) {
    await sendToCustomer(tx, {
      shopId, conversationId: o.conversation_id, kind: "tracking", template: "shipping_update", now: new Date(+rt.now + 2),
      body: WA_TEMPLATES.shipping_update({ order_no: o.order_no, courier: cap(c), tracking: trackingNo }),
    });
  }
  return { courier: c, trackingNo, fee };
}

const STAGES: Array<{ status: "picked" | "in_transit" | "delivered"; hours: Record<Zone, number>; note: string }> = [
  { status: "picked", hours: { inside_dhaka: 4, sub_dhaka: 6, outside_dhaka: 6 }, note: "Picked up from shop" },
  { status: "in_transit", hours: { inside_dhaka: 10, sub_dhaka: 16, outside_dhaka: 20 }, note: "At sorting hub" },
  { status: "delivered", hours: { inside_dhaka: 24, sub_dhaka: 36, outside_dhaka: 60 }, note: "Delivered to customer" },
];

/** Simulated courier tracking, advanced lazily from the shop clock. */
export async function progressShipments(tx: Tx, shopId: string, now: Date) {
  const rows = await tx.query<{ id: string; order_id: string; status: string; zone: Zone; booked_at: Date; events: Array<{ status: string; at: string; note: string }>; courier: string }>(
    "select id, order_id, status, zone, booked_at, events, courier from shipments where shop_id=$1 and status in ('booked','picked','in_transit')",
    [shopId],
  );
  let delivered = 0;
  for (const s of rows) {
    const events = [...s.events];
    let status = s.status;
    for (const st of STAGES) {
      const at = new Date(new Date(s.booked_at).getTime() + st.hours[s.zone] * 3600000);
      if (at <= now && !events.some((e) => e.status === st.status)) {
        events.push({ status: st.status, at: at.toISOString(), note: st.note });
        status = st.status;
      }
    }
    if (status === s.status) continue;
    await tx.query("update shipments set status=$2, events=$3 where id=$1", [s.id, status, JSON.stringify(events)]);
    if (status === "delivered") {
      delivered++;
      await markDelivered(tx, shopId, s.order_id, new Date(events.at(-1)!.at));
    }
  }
  return { delivered };
}

async function markDelivered(tx: Tx, shopId: string, orderId: string, at: Date) {
  const [o] = await tx.query<{ status: string; order_no: string; conversation_id: string | null; customer_id: string | null; reseller_id: string | null; subtotal: number }>(
    "select status, order_no, conversation_id, customer_id, reseller_id, subtotal from orders where id=$1", [orderId]);
  if (!o || o.status !== "shipped") return;
  await tx.query("update orders set status='delivered' where id=$1", [orderId]);
  await orderEvent(tx, shopId, orderId, "delivered", "Delivered", "system", at);
  await audit(tx, shopId, { type: "system", id: "courier-sim" }, "order.delivered", "order", orderId, {});
  if (o.customer_id) await tx.query("update customers set orders_count = orders_count + 1 where id=$1", [o.customer_id]);
  if (o.reseller_id) {
    await tx.query("insert into commission_ledger (shop_id, reseller_id, order_id, amount, type) values ($1,$2,$3,$4,'earned')", [shopId, o.reseller_id, orderId, Math.round(o.subtotal * 0.1)]);
  }
  // thank-you message is gated on consent
  const [consent] = o.customer_id
    ? await tx.query<{ granted: boolean }>("select granted from consents where customer_id=$1 and purpose='order_updates'", [o.customer_id])
    : [];
  if (!o.conversation_id) return;
  const [shop] = await tx.query<{ name: string }>("select name from shops where id=$1", [shopId]);
  if (consent?.granted) {
    const r = await sendToCustomer(tx, {
      shopId, conversationId: o.conversation_id, kind: "thank_you", template: "delivery_thanks", now: new Date(+at + 1000),
      body: WA_TEMPLATES.delivery_thanks({ shop: shop.name, order_no: o.order_no }),
    });
    await orderEvent(tx, shopId, orderId, "thank_you", r.status === "sent" ? "Thank-you sent (customer consented to order updates)" : "Thank-you not sent: messaging window closed", "agent", new Date(+at + 1000));
  } else {
    await orderEvent(tx, shopId, orderId, "thank_you_skipped", "Thank-you not sent: no consent for order updates", "agent", new Date(+at + 1000));
  }
}

export async function markReturned(tx: Tx, shopId: string, orderId: string, actor: Actor) {
  const rt = await runtime(tx, shopId);
  const [o] = await tx.query<{ status: string; customer_id: string | null }>("select status, customer_id from orders where id=$1 and shop_id=$2", [orderId, shopId]);
  if (!o || o.status !== "shipped") throw new UserError("Only shipped orders can be marked returned");
  await tx.query("update orders set status='returned' where id=$1", [orderId]);
  await tx.query("update shipments set status='returned' where order_id=$1", [orderId]);
  for (const it of await tx.query<{ variant_id: string; qty: number }>("select variant_id, qty from order_items where order_id=$1", [orderId])) {
    await tx.query("select restock($1,$2)", [it.variant_id, it.qty]);
  }
  if (o.customer_id) await tx.query("update customers set returns_count = returns_count + 1 where id=$1", [o.customer_id]);
  await orderEvent(tx, shopId, orderId, "returned", "Returned by courier · units restocked", actor.type, rt.now);
  await audit(tx, shopId, actor, "order.returned", "order", orderId, { restocked: true });
}
