import "server-only";
import { asService } from "@/lib/db";
import { callProvider, embedText, loadKeyPool, modelFor } from "./providers";
import { createRouter, type RouterStore } from "./router";

// Postgres-backed counters: serverless instances share nothing in memory.
const store: RouterStore = {
  async health(aliases) {
    if (!aliases.length) return { fails: {}, usage: {} };
    const rows = await asService((tx) =>
      tx.query<{ key: string; n: number }>(
        `select key, sum(count)::int n from rate_limits
         where (key = any($1) and window_start > now() - interval '60 seconds')
            or (key = any($2) and window_start > now() - interval '10 minutes')
         group by key`,
        [aliases.map((a) => `cb:${a}`), aliases.map((a) => `use:${a}`)],
      ),
    );
    const fails: Record<string, number> = {};
    const usage: Record<string, number> = {};
    for (const r of rows) {
      if (r.key.startsWith("cb:")) fails[r.key.slice(3)] = r.n;
      else usage[r.key.slice(4)] = r.n;
    }
    return { fails, usage };
  },
  async recordUse(alias) {
    await asService((tx) => tx.query("select app.hit($1, 60)", [`use:${alias}`]));
  },
  async recordFailure(alias) {
    await asService((tx) => tx.query("select app.hit($1, 60)", [`cb:${alias}`]));
  },
  async shopUsage(shopId, increment) {
    const key = `ai:shop:${shopId}:day`;
    if (increment) {
      const [r] = await asService((tx) => tx.query<{ n: number }>("select app.hit($1, 86400) n", [key]));
      return r.n;
    }
    const [r] = await asService((tx) =>
      tx.query<{ n: number }>("select coalesce(sum(count),0)::int n from rate_limits where key = $1 and window_start > now() - interval '1 day'", [key]),
    );
    return r.n;
  },
};

export const router = createRouter({
  keys: loadKeyPool(),
  store,
  call: callProvider,
  embed: embedText,
  model: (p) => modelFor(p),
  disabled: () => process.env.AI_PROVIDERS_DISABLED === "true",
});

export { ROUTES } from "./router";
