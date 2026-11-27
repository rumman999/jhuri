import { cookies } from "next/headers";
import { fail, handle, ok, rateLimit } from "@/lib/api";
import { readPaymentScreenshot } from "@/lib/agents/writers";
import { asService } from "@/lib/db";
import { loadPublicOrder } from "@/lib/public-order";
import { submitPayment } from "@/lib/services/payments";
import { MAX_UPLOAD_BYTES, putUpload, sniffImage } from "@/lib/storage";

/** Screenshot → Gemini vision → TrxID + amount → rule matcher. Falls back to asking for the TrxID. */
export const POST = handle(async (req, { params }) => {
  await rateLimit("public-shot", 6, 300);
  const { token } = await params;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return fail("Attach an image");
  if (file.size > MAX_UPLOAD_BYTES) return fail("Image must be 3 MB or smaller", 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffImage(bytes);
  if (!mime) return fail("Only PNG, JPEG or WebP images are accepted", 415);

  const o = await asService((tx) => loadPublicOrder(tx, token));
  if (o.status !== "awaiting_payment") return ok({ status: "not_waiting", orderStatus: o.status });
  const path = await putUpload(o.shopId, bytes, mime);
  const aiOff = o.isDemo && (await cookies()).get("jh_ai_off")?.value === "1";
  const v = await readPaymentScreenshot(o.shopId, { mime, data: Buffer.from(bytes).toString("base64") }, { aiOff });
  if (!v.ok) return ok({ status: "type_trx", reason: "Could not read the screenshot" });
  const r = await asService((tx) =>
    submitPayment(tx, { orderId: o.orderId, trxId: v.trxId, method: v.method, claimedAmount: v.amount, screenshotUrl: path, via: "screenshot", agentRunId: v.runId }),
  );
  return ok({ ...r, read: { trxId: v.trxId, amount: v.amount, method: v.method } });
});
