import { z } from "zod";
import { handle, ok, parseBody, rateLimit } from "@/lib/api";
import { asService } from "@/lib/db";
import { loadPublicOrder } from "@/lib/public-order";
import { UserError } from "@/lib/services/core";

const Body = z.object({ purpose: z.enum(["order_updates", "marketing"]), granted: z.boolean() });

export const POST = handle(async (req, { params }) => {
  await rateLimit("public-consent", 20, 300);
  const { token } = await params;
  const b = await parseBody(req, Body);
  await asService(async (tx) => {
    const o = await loadPublicOrder(tx, token);
    if (!o.customerId) throw new UserError("No customer record");
    await tx.query(
      `insert into consents (shop_id, customer_id, purpose, granted) values ($1,$2,$3,$4)
       on conflict (customer_id, purpose) do update set granted = excluded.granted`, [o.shopId, o.customerId, b.purpose, b.granted]);
    if (b.purpose === "marketing") await tx.query("update customers set consent_marketing=$2 where id=$1", [o.customerId, b.granted]);
    await tx.query("insert into audit_logs (shop_id, actor_type, actor_id, action, entity, entity_id, diff) values ($1,'system','customer-link','consent.changed','customer',$2,$3)",
      [o.shopId, o.customerId, JSON.stringify(b)]);
  });
  return ok(b);
});
