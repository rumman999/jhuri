import { z } from "zod";
import { cookies } from "next/headers";
import { handle, ok, parseBody } from "@/lib/api";
import { assertDemoMode } from "@/lib/demo";

const Body = z.object({ off: z.boolean() });

/** Demo-only switch: forces rule-based fallbacks. The cookie is honoured only for demo shops. */
export const POST = handle(async (req) => {
  assertDemoMode();
  const { off } = await parseBody(req, Body);
  (await cookies()).set("jh_ai_off", off ? "1" : "0", { path: "/", sameSite: "lax", httpOnly: true });
  return ok({ off });
});
