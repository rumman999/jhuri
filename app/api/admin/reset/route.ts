import { fail, handle, ok, rateLimit } from "@/lib/api";
import { getSellerCtx } from "@/lib/context";
import { DEMO_USERS } from "@/lib/seed/constants";
import { resetDemoShop } from "@/lib/seed/reset";

/** Works only for the signed-in demo platform admin. */
export const POST = handle(async () => {
  await rateLimit("admin-reset", 5, 600);
  const ctx = await getSellerCtx();
  if (!ctx?.isPlatformAdmin || ctx.userId !== DEMO_USERS.admin.id) return fail("Only the signed-in demo admin can reset demo shops", 403, "forbidden");
  await resetDemoShop("rina", ctx.userId);
  await resetDemoShop("ammu", ctx.userId);
  return ok({ reset: ["rina", "ammu"] });
});
