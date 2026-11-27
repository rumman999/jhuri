import { z } from "zod";
import { handle, ok, parseBody, rateLimit, fail } from "@/lib/api";
import { signIn } from "@/lib/auth/session";

const Body = z.object({ email: z.string().email().max(200), password: z.string().min(6).max(200) });

export const POST = handle(async (req) => {
  await rateLimit("login", 10, 300);
  const b = await parseBody(req, Body);
  const r = await signIn(b.email, b.password);
  if (!r.ok) return fail(r.error, 401, "auth");
  return ok({ userId: r.userId });
});
