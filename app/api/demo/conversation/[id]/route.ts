import { handle, ok, rateLimit } from "@/lib/api";
import { asService } from "@/lib/db";
import { assertDemoMode, demoConversation } from "@/lib/demo";

/** What the customer's phone shows: the chat thread and the latest order link token. */
export const GET = handle(async (_req, { params }) => {
  assertDemoMode();
  await rateLimit("demo-poll", 400, 300);
  const { id } = await params;
  const data = await asService(async (tx) => {
    const c = await demoConversation(tx, id);
    const messages = await tx.query<{ id: string; direction: string; body: string; created_at: Date }>(
      "select id, direction, body, created_at from messages where conversation_id=$1 order by created_at, id", [c.id]);
    const [o] = await tx.query<{ id: string; public_token: string; status: string; order_no: string }>(
      "select id, public_token, status, order_no from orders where conversation_id=$1 order by created_at desc limit 1", [c.id]);
    return { messages, order: o ?? null };
  });
  return ok(data, { headers: { "cache-control": "no-store" } });
});
