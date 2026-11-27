import { z } from "zod";
import { handle, ok, parseBody, rateLimit } from "@/lib/api";
import { asService } from "@/lib/db";
import { bnDigitsToLatin } from "@/lib/domain/text";
import { loadPublicOrder } from "@/lib/public-order";
import { submitPayment } from "@/lib/services/payments";

const Body = z.object({ trxId: z.string().trim().min(8).max(20).transform((s) => bnDigitsToLatin(s).toUpperCase().replace(/\s+/g, "")).pipe(z.string().regex(/^[A-Z0-9]{8,12}$/, "TrxID is 8–12 letters and numbers")) });

export const POST = handle(async (req, { params }) => {
  await rateLimit("public-pay", 10, 300);
  const { token } = await params;
  const { trxId } = await parseBody(req, Body);
  const r = await asService(async (tx) => {
    const o = await loadPublicOrder(tx, token);
    return submitPayment(tx, { orderId: o.orderId, trxId, via: "text" });
  });
  return ok(r);
});
