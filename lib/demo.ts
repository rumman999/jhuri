import "server-only";
import { UserError } from "@/lib/services/core";
import type { Tx } from "@/lib/db";
import { SHOP_RINA } from "@/lib/seed/constants";

export function assertDemoMode() {
  if (process.env.DEMO_MODE !== "true") throw new UserError("Demo mode is off", "forbidden");
}

/** Demo endpoints only ever touch scripted conversations in the demo shop. */
export async function demoConversation(tx: Tx, id: string) {
  const [c] = await tx.query<{ id: string; shop_id: string }>(
    "select c.id, c.shop_id from conversations c join shops s on s.id=c.shop_id where c.id=$1 and c.is_demo_script and s.is_demo and c.shop_id=$2",
    [id, SHOP_RINA],
  );
  if (!c) throw new UserError("Demo conversation not found", "not_found");
  return c;
}
