import crypto from "node:crypto";
import { fail, handle, ok } from "@/lib/api";
import { asService } from "@/lib/db";
import { resetDemoShop } from "@/lib/seed/reset";
import { runTimers } from "@/lib/services/timers";

/** Vercel Cron (daily): reset demo shops, run timers for real shops, purge old counters. */
export const GET = handle(async (req) => {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  if (!secret || got.length !== want.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want))) return fail("Unauthorized", 401, "auth");
  if (process.env.DEMO_MODE === "true") {
    await resetDemoShop("rina");
    await resetDemoShop("ammu");
  }
  const shops = await asService((tx) => tx.query<{ id: string }>("select id from shops where not is_demo"));
  for (const s of shops) await asService((tx) => runTimers(tx, s.id));
  await asService((tx) => tx.query("delete from rate_limits where window_start < now() - interval '2 days'"));
  return ok({ demoReset: process.env.DEMO_MODE === "true", timersRun: shops.length });
});
