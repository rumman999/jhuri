import type { ZodType, ZodTypeDef } from "zod";
import {
  callProvider,
  embedText,
  loadKeyPool,
  modelFor,
  parseJsonLoose,
  ProviderError,
  type ApiKey,
  type CallInput,
  type Provider,
} from "./providers";

export type Task = "extraction" | "reply" | "caption" | "insights" | "vision" | "embedding";

/** Task-based routing: fastest for extraction, best Bangla for writing, Gemini-only for images. */
export const ROUTES: Record<Task, Provider[]> = {
  extraction: ["groq", "gemini", "openrouter"],
  reply: ["gemini", "openrouter", "groq"],
  caption: ["gemini", "openrouter", "groq"],
  insights: ["gemini", "openrouter", "groq"],
  vision: ["gemini"],
  embedding: ["gemini"],
};

export const TIMEOUT_MS = 8000;
const BREAKER_FAILS = 3;
const BREAKER_WINDOW_S = 60;

export interface Attempt {
  key: string;
  ok: boolean;
  error?: string;
  ms: number;
}

export type RouterResult<T> =
  | { ok: true; data: T; raw: string; provider: Provider; model: string; keyAlias: string; latencyMs: number; fallback: "none" | "provider"; attempts: Attempt[] }
  | { ok: false; reason: string; attempts: Attempt[]; latencyMs: number };

/** Persistence for counters/breakers. Backed by the rate_limits table in production. */
export interface RouterStore {
  /** recent failure counts (last 60s) and usage counts (last 10 min), keyed by alias */
  health(aliases: string[]): Promise<{ fails: Record<string, number>; usage: Record<string, number> }>;
  recordUse(alias: string): Promise<void>;
  recordFailure(alias: string): Promise<void>;
  /** increments and returns today's count for the shop */
  shopUsage(shopId: string, increment: boolean): Promise<number>;
}

export interface RouterDeps {
  keys: ApiKey[];
  store: RouterStore;
  call: typeof callProvider;
  embed: typeof embedText;
  model: (p: Provider) => string | undefined;
  disabled: () => boolean;
}

export interface RunOptions<T> {
  task: Exclude<Task, "embedding">;
  shopId: string | null;
  shopDailyCap?: number;
  system: string;
  prompt: string;
  images?: CallInput["images"];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  schema?: ZodType<T, ZodTypeDef, any>; // when given, output must be JSON that passes the schema
  temperature?: number;
  disabled?: boolean; // e.g. the demo's "AI providers off" switch
}

export function createRouter(deps: RouterDeps) {
  async function orderedKeys(providers: Provider[]): Promise<ApiKey[]> {
    const keys = deps.keys.filter((k) => providers.includes(k.provider) && deps.model(k.provider));
    const { fails, usage } = await deps.store.health(keys.map((k) => k.alias));
    const healthy = keys.filter((k) => (fails[k.alias] ?? 0) < BREAKER_FAILS);
    // provider order first, then the least-used healthy key within each provider
    return providers.flatMap((p) =>
      healthy.filter((k) => k.provider === p).sort((a, b) => (usage[a.alias] ?? 0) - (usage[b.alias] ?? 0)),
    );
  }

  async function run<T = string>(opts: RunOptions<T>): Promise<RouterResult<T>> {
    const t0 = Date.now();
    const attempts: Attempt[] = [];
    if (opts.disabled || deps.disabled()) return { ok: false, reason: "providers_disabled", attempts, latencyMs: 0 };
    if (opts.shopId && opts.shopDailyCap != null) {
      const used = await deps.store.shopUsage(opts.shopId, false);
      if (used >= opts.shopDailyCap) return { ok: false, reason: "shop_daily_cap", attempts, latencyMs: 0 };
    }
    const providers = ROUTES[opts.task];
    const keys = await orderedKeys(providers);
    if (!keys.length) return { ok: false, reason: "no_healthy_keys", attempts, latencyMs: Date.now() - t0 };

    for (const k of keys) {
      const model = deps.model(k.provider)!;
      const t1 = Date.now();
      try {
        await deps.store.recordUse(k.alias);
        const raw = await deps.call(k, model, { system: opts.system, prompt: opts.prompt, images: opts.images, json: !!opts.schema, temperature: opts.temperature }, TIMEOUT_MS);
        let data: T;
        if (opts.schema) {
          const parsed = opts.schema.safeParse(parseJsonLoose(raw));
          if (!parsed.success) throw new ProviderError("invalid", "schema: " + parsed.error.issues.slice(0, 2).map((i) => i.path.join(".") + " " + i.message).join("; "));
          data = parsed.data;
        } else data = raw as unknown as T;
        attempts.push({ key: k.alias, ok: true, ms: Date.now() - t1 });
        if (opts.shopId) await deps.store.shopUsage(opts.shopId, true);
        return {
          ok: true, data, raw, provider: k.provider, model, keyAlias: k.alias, latencyMs: Date.now() - t0,
          fallback: k.provider === providers[0] ? "none" : "provider", attempts,
        };
      } catch (e) {
        const msg = e instanceof ProviderError ? `${e.code}: ${e.message}` : `error: ${(e as Error).message}`;
        attempts.push({ key: k.alias, ok: false, error: msg.slice(0, 160), ms: Date.now() - t1 });
        await deps.store.recordFailure(k.alias);
      }
    }
    return { ok: false, reason: "all_providers_failed", attempts, latencyMs: Date.now() - t0 };
  }

  async function embed(text: string): Promise<{ ok: true; vector: number[]; keyAlias: string } | { ok: false; attempts: Attempt[] }> {
    const attempts: Attempt[] = [];
    if (deps.disabled()) return { ok: false, attempts };
    const model = process.env.GEMINI_EMBED_MODEL;
    if (!model) return { ok: false, attempts };
    for (const k of await orderedKeys(["gemini"])) {
      const t1 = Date.now();
      try {
        await deps.store.recordUse(k.alias);
        const vector = await deps.embed(k, model, text, TIMEOUT_MS);
        return { ok: true, vector, keyAlias: k.alias };
      } catch (e) {
        attempts.push({ key: k.alias, ok: false, error: (e as Error).message, ms: Date.now() - t1 });
        await deps.store.recordFailure(k.alias);
      }
    }
    return { ok: false, attempts };
  }

  return { run, embed };
}

export const defaultRouterParts = { loadKeyPool, modelFor, callProvider, embedText, BREAKER_WINDOW_S };
