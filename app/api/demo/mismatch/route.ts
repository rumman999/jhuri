import { handle, ok, rateLimit } from "@/lib/api";
import { asService } from "@/lib/db";
import { assertDemoMode } from "@/lib/demo";
import { DEMO_SCRIPT, SHOP_RINA } from "@/lib/seed/constants";
import { createOrder } from "@/lib/services/orders";

/** Scripted case 2: an order whose bKash payment is ৳1,500 short of ৳1,780 → goes to Approvals. */
export const POST = handle(async (req) => {
  assertDemoMode();
  await rateLimit("demo-mismatch", 10, 300);
  const origin = new URL(req.url).origin;
  const token = await asService(async (tx) => {
    const [existing] = await tx.query<{ public_token: string }>(
      `select o.public_token from orders o join customers c on c.id=o.customer_id
       where o.shop_id=$1 and c.phone_e164=$2 and o.status='awaiting_payment' and o.total=1780
         and not exists (select 1 from payments p where p.order_id=o.id) order by o.created_at desc limit 1`,
      [SHOP_RINA, DEMO_SCRIPT.mismatch.senderPhone]);
    if (existing) return existing.public_token;
    const [v] = await tx.query<{ id: string }>(
      "select v.id from variants v join products p on p.id=v.product_id where p.shop_id=$1 and p.code='TP-04' and v.size='M'", [SHOP_RINA]);
    await tx.query("update variants set stock_qty = greatest(stock_qty, reserved_qty + 2) where id=$1", [v.id]);
    const r = await createOrder(tx, {
      shopId: SHOP_RINA, actor: { type: "system", id: "demo" }, source: "manual",
      customer: { name: DEMO_SCRIPT.mismatch.customerName, phone: DEMO_SCRIPT.mismatch.senderPhone, address: "House 9, Road 2, Kandirpar, Cumilla" },
      items: [{ variantId: v.id, qty: 1 }], paymentMode: "prepaid", baseUrl: origin,
    });
    return r.token;
  });
  return ok({ token, screenshot: DEMO_SCRIPT.mismatch.screenshot });
});
