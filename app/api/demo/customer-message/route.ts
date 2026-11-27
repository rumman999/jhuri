import { z } from "zod";
import { handle, ok, parseBody, rateLimit } from "@/lib/api";
import { asService } from "@/lib/db";
import { assertDemoMode, demoConversation } from "@/lib/demo";
import { receiveFromCustomer } from "@/lib/services/channels";
import { runtime } from "@/lib/services/core";

const Body = z.object({ conversationId: z.string().uuid(), body: z.string().trim().min(1).max(500) });

/** Simulated WhatsApp webhook for the demo phone. */
export const POST = handle(async (req) => {
  assertDemoMode();
  await rateLimit("demo-msg", 30, 300);
  const b = await parseBody(req, Body);
  const messageId = await asService(async (tx) => {
    const c = await demoConversation(tx, b.conversationId);
    const rt = await runtime(tx, c.shop_id);
    return receiveFromCustomer(tx, c.shop_id, c.id, b.body, rt.now);
  });
  return ok({ messageId });
});
