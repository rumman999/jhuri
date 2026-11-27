import "server-only";
import { asService, asUser } from "@/lib/db";
import { SHOP_AMMU, SHOP_RINA } from "./constants";
import { seedShopData } from "./seed";

/** Clears and re-seeds one demo shop. As a user, reset_demo_shop() itself enforces platform-admin. */
export async function resetDemoShop(which: "rina" | "ammu", asUserId?: string) {
  const id = which === "rina" ? SHOP_RINA : SHOP_AMMU;
  if (asUserId) await asUser(asUserId, (tx) => tx.query("select reset_demo_shop($1)", [id]));
  else await asService((tx) => tx.query("select reset_demo_shop($1)", [id]));
  await asService((tx) => seedShopData(tx, which));
}
