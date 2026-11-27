import { config } from "dotenv";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { callProvider, embedText, loadKeyPool, modelFor } from "@/lib/ai/providers";
import { createRouter, type RouterStore } from "@/lib/ai/router";
import { MESSAGE_AGENT_SYSTEM, messageAgentPrompt } from "@/lib/agents/prompts";
import { MessageAgentSchema } from "@/lib/agents/message-schema";
import { redact } from "@/lib/domain/redact";

/** One live smoke test against the real providers. Run with: LIVE_AI=1 npx vitest run tests/live */
const live = process.env.LIVE_AI === "1";
if (live) config({ path: ".env.local", override: true });

const store: RouterStore = { health: async () => ({ fails: {}, usage: {} }), recordUse: async () => {}, recordFailure: async () => {}, shopUsage: async () => 0 };

describe.skipIf(!live)("live LLM smoke test", () => {
  const router = () => createRouter({ keys: loadKeyPool(), store, call: callProvider, embed: embedText, model: (p) => modelFor(p), disabled: () => false });
  it("extracts the demo message through the router", async () => {
    const red = redact("apu SR-12 lal ta 1ta nibo. Rahima, 01৭১২৩৪৫৬৭৮, house 12 road 5 Mirpur 10 Dhaka");
    const r = await router().run({ task: "extraction", shopId: null, system: MESSAGE_AGENT_SYSTEM, prompt: messageAgentPrompt(red.text), schema: MessageAgentSchema, temperature: 0 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.product_code).toBe("SR-12");
      expect(r.data.intent).toBe("order");
      console.log("extraction via", r.keyAlias, r.latencyMs, "ms");
    }
  });
  it("writes Bangla via the writing route", async () => {
    const r = await router().run({ task: "caption", shopId: null, system: "Reply in Bangla script only. JSON only.", prompt: 'Return {"text": "<one short Bangla sentence about a red saree>"}', schema: z.object({ text: z.string() }) });
    expect(r.ok && /[ঀ-৿]/.test(r.data.text)).toBe(true);
  });
  it("embeds with 768 dimensions", async () => {
    const r = await router().embed("শাড়ি delivery charge");
    expect(r.ok && r.vector.length).toBe(768);
  });
});
