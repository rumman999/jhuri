import { handle, ok, rateLimit } from "@/lib/api";
import { asService } from "@/lib/db";
import { loadPublicOrder, toPublic } from "@/lib/public-order";
import { runTimers } from "@/lib/services/timers";

export const GET = handle(async (_req, { params }) => {
  await rateLimit("public-order", 120, 60);
  const { token } = await params;
  const o = await asService(async (tx) => {
    const first = await loadPublicOrder(tx, token);
    await runTimers(tx, first.shopId); // tracking advances lazily on read
    return loadPublicOrder(tx, token);
  });
  return ok(toPublic(o), { headers: { "cache-control": "no-store" } });
});
