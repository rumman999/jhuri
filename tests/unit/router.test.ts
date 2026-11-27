import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ProviderError, type ApiKey } from "@/lib/ai/providers";
import { createRouter, type RouterStore } from "@/lib/ai/router";

function memStore(): RouterStore & { fails: Record<string, number> } {
  const fails: Record<string, number> = {};
  const usage: Record<string, number> = {};
  let shop = 0;
  return {
    fails,
    async health() { return { fails: { ...fails }, usage: { ...usage } }; },
    async recordUse(a) { usage[a] = (usage[a] ?? 0) + 1; },
    async recordFailure(a) { fails[a] = (fails[a] ?? 0) + 1; },
    async shopUsage(_s, inc) { if (inc) shop++; return shop; },
  };
}

const keys: ApiKey[] = [
  { provider: "groq", alias: "groq#1", key: "g1" }, { provider: "groq", alias: "groq#2", key: "g2" },
  { provider: "gemini", alias: "gemini#1", key: "m1" }, { provider: "openrouter", alias: "openrouter#1", key: "o1" },
];
const base = { keys, embed: vi.fn(), model: () => "test-model", disabled: () => false };
const Schema = z.object({ a: z.number() });

describe("LLM router", () => {
  it("rotates keys on 429, then falls back to the next provider", async () => {
    const call = vi.fn(async (k: ApiKey) => {
      if (k.provider === "groq") throw new ProviderError("rate_limited", "429");
      return '{"a":1}';
    });
    const r = createRouter({ ...base, store: memStore(), call });
    const res = await r.run({ task: "extraction", shopId: null, system: "s", prompt: "p", schema: Schema });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.keyAlias).toBe("gemini#1");
      expect(res.fallback).toBe("provider");
      expect(res.attempts.map((a) => a.key)).toEqual(["groq#1", "groq#2", "gemini#1"]);
    }
  });
  it("treats Zod-invalid output as a failure", async () => {
    const call = vi.fn(async (k: ApiKey) => (k.provider === "openrouter" ? '{"a":2}' : '{"a":"nope"}'));
    const r = createRouter({ ...base, store: memStore(), call });
    const res = await r.run({ task: "extraction", shopId: null, system: "s", prompt: "p", schema: Schema });
    expect(res.ok && res.data).toEqual({ a: 2 });
  });
  it("opens the circuit after 3 failures", async () => {
    const store = memStore();
    store.fails["groq#1"] = 3;
    const call = vi.fn(async () => '{"a":1}');
    const res = await createRouter({ ...base, store, call }).run({ task: "extraction", shopId: null, system: "s", prompt: "p", schema: Schema });
    expect(res.ok && res.keyAlias).toBe("groq#2");
  });
  it("reports total failure so callers use the rule fallback", async () => {
    const call = vi.fn(async () => { throw new ProviderError("timeout", "timeout >8000ms"); });
    const res = await createRouter({ ...base, store: memStore(), call }).run({ task: "extraction", shopId: null, system: "s", prompt: "p" });
    expect(res.ok).toBe(false);
  });
  it("vision is Gemini-only", async () => {
    const call = vi.fn(async () => { throw new ProviderError("http", "500"); });
    await createRouter({ ...base, store: memStore(), call }).run({ task: "vision", shopId: null, system: "s", prompt: "p" });
    expect(call.mock.calls.every(([k]) => (k as ApiKey).provider === "gemini")).toBe(true);
  });
  it("respects the per-shop daily cap", async () => {
    const store = memStore();
    await store.shopUsage("s", true);
    const res = await createRouter({ ...base, store, call: vi.fn() }).run({ task: "reply", shopId: "s", shopDailyCap: 1, system: "s", prompt: "p" });
    expect(!res.ok && res.reason).toBe("shop_daily_cap");
  });
  it("honours the providers-off switch", async () => {
    const res = await createRouter({ ...base, store: memStore(), call: vi.fn() }).run({ task: "reply", shopId: null, system: "s", prompt: "p", disabled: true });
    expect(!res.ok && res.reason).toBe("providers_disabled");
  });
});
