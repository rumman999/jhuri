import { handle, ok, rateLimit } from "@/lib/api";
import { asService } from "@/lib/db";
import { assertDemoMode } from "@/lib/demo";
import { DEMO_SCRIPT, SHOP_RINA } from "@/lib/seed/constants";
import { runtime } from "@/lib/services/core";

/** Starts a fresh scripted run: new conversation, scripted bKash receipt rewound, SR-12 red in stock. */
export const POST = handle(async () => {
  assertDemoMode();
  await rateLimit("demo-start", 20, 300);
  const id = await asService(async (tx) => {
    const rt = await runtime(tx, SHOP_RINA);
    await tx.query("delete from payments where shop_id=$1 and trx_id=$2", [SHOP_RINA, DEMO_SCRIPT.trxId]);
    await tx.query(
      `insert into wallet_transactions (shop_id, method, trx_id, amount, sender_phone, received_at) values ($1,'bkash',$2,$3,$4,$5)
       on conflict (method, trx_id) do update set matched_order_id = null, amount = excluded.amount, shop_id = excluded.shop_id`,
      [SHOP_RINA, DEMO_SCRIPT.trxId, DEMO_SCRIPT.amount, DEMO_SCRIPT.senderPhone, rt.now],
    );
    await tx.query(
      `update variants v set stock_qty = v.reserved_qty + 5 from products p
       where p.id=v.product_id and p.shop_id=$1 and p.code='SR-12' and v.color='red' and v.stock_qty - v.reserved_qty < 1`, [SHOP_RINA]);
    const [c] = await tx.query<{ id: string }>(
      "insert into conversations (shop_id, channel, handle, is_demo_script) values ($1,'whatsapp',$2,true) returning id", [SHOP_RINA, DEMO_SCRIPT.customerHandle]);
    return c.id;
  });
  return ok({ conversationId: id, script: DEMO_SCRIPT.message });
});
