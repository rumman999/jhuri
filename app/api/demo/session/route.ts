import { z } from "zod";
import { cookies } from "next/headers";
import { handle, ok, parseBody, rateLimit, fail } from "@/lib/api";
import { signIn } from "@/lib/auth/session";
import { DEMO_PASSWORD, DEMO_USERS, SHOP_RINA } from "@/lib/seed/constants";

const Body = z.object({ who: z.enum(["rina", "staff", "reseller", "ammu", "admin"]) });

/** Signs into a seeded demo account. Only works while DEMO_MODE=true. */
export const POST = handle(async (req) => {
  if (process.env.DEMO_MODE !== "true") return fail("Demo mode is off", 403, "forbidden");
  await rateLimit("demo-session", 30, 300);
  const { who } = await parseBody(req, Body);
  const r = await signIn(DEMO_USERS[who].email, DEMO_PASSWORD);
  if (!r.ok) return fail(r.error, 500, "demo_auth");
  if (who === "rina" || who === "staff" || who === "reseller") (await cookies()).set("jh_shop", SHOP_RINA, { path: "/", sameSite: "lax", httpOnly: true });
  return ok({ userId: r.userId });
});
