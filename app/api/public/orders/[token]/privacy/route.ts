import crypto from "node:crypto";
import { z } from "zod";
import { fail, handle, ok, parseBody, rateLimit } from "@/lib/api";
import { asService } from "@/lib/db";
import { loadPublicOrder } from "@/lib/public-order";
import { UserError } from "@/lib/services/core";

const Body = z.discriminatedUnion("step", [
  z.object({ step: z.literal("request"), type: z.enum(["export", "delete"]) }),
  z.object({ step: z.literal("verify"), requestId: z.string().uuid(), otp: z.string().regex(/^\d{6}$/) }),
]);

const hash = (otp: string, id: string) => crypto.createHash("sha256").update(`${id}:${otp}`).digest("hex");

/** Export/delete after a (simulated) OTP to the masked phone. Deletion anonymises orders. */
export const POST = handle(async (req, { params }) => {
  await rateLimit("public-otp", 5, 600);
  const { token } = await params;
  const b = await parseBody(req, Body);
  return asService(async (tx) => {
    const o = await loadPublicOrder(tx, token);
    if (!o.customerId) throw new UserError("No customer data on this order");
    if (b.step === "request") {
      const otp = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
      const [r] = await tx.query<{ id: string }>("insert into data_requests (shop_id, customer_id, type, status) values ($1,$2,$3,'otp_sent') returning id", [o.shopId, o.customerId, b.type]);
      await tx.query("update data_requests set otp_hash=$2 where id=$1", [r.id, hash(otp, r.id)]);
      // SMS is simulated: the code is shown on screen (and only in this response).
      return ok({ requestId: r.id, sentTo: o.phoneMasked, simulatedOtp: otp });
    }
    const [r] = await tx.query<{ id: string; type: string; status: string; otp_hash: string; customer_id: string; created_at: Date }>(
      "select id, type, status, otp_hash, customer_id, created_at from data_requests where id=$1 and customer_id=$2", [b.requestId, o.customerId]);
    if (!r || r.status !== "otp_sent") return fail("Request not found or already used", 404);
    if (+new Date(r.created_at) < Date.now() - 10 * 60000) return fail("Code expired", 410);
    if (hash(b.otp, r.id) !== r.otp_hash) return fail("Wrong code", 401);
    await tx.query("update data_requests set status='completed', otp_hash=null where id=$1", [r.id]);
    if (r.type === "export") {
      const [c] = await tx.query("select name, phone_e164, address, district, tags, orders_count, consent_marketing, created_at from customers where id=$1", [r.customer_id]);
      const orders = await tx.query("select order_no, status, total, created_at, ship_address from orders where customer_id=$1 order by created_at", [r.customer_id]);
      const consents = await tx.query("select purpose, granted, updated_at from consents where customer_id=$1", [r.customer_id]);
      const memory = await tx.query("select key, value, source, expires_at from agent_memory where subject='customer' and subject_id=$1", [r.customer_id]);
      await tx.query("insert into audit_logs (shop_id, actor_type, actor_id, action, entity, entity_id) values ($1,'system','customer-link','privacy.export','customer',$2)", [o.shopId, r.customer_id]);
      return ok({ type: "export", data: { customer: c, orders, consents, memory, exported_at: new Date().toISOString() } });
    }
    // delete: anonymise the person, keep order rows for the shop's accounts
    await tx.query("update customers set name='Deleted customer', phone_e164=null, address=null, tags='{}', consent_marketing=false, anonymised_at=now() where id=$1", [r.customer_id]);
    await tx.query("update orders set ship_name='Deleted customer', ship_phone=null, ship_address=null where customer_id=$1", [r.customer_id]);
    await tx.query("delete from agent_memory where subject='customer' and subject_id=$1", [r.customer_id]);
    await tx.query("update consents set granted=false where customer_id=$1", [r.customer_id]);
    await tx.query("insert into audit_logs (shop_id, actor_type, actor_id, action, entity, entity_id) values ($1,'system','customer-link','privacy.delete','customer',$2)", [o.shopId, r.customer_id]);
    return ok({ type: "delete", done: true });
  });
});
