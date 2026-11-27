import "server-only";
import { z } from "zod";
import { router } from "@/lib/ai";
import { isValidTrxId } from "@/lib/domain/phone";
import { redact } from "@/lib/domain/redact";
import type { Lang } from "@/lib/domain/rules-extractor";
import { formatTaka } from "@/lib/domain/text";
import { searchKb, type KbHit } from "@/lib/kb/search";
import { logRun } from "./log";
import { CONTENT_AGENT_SYSTEM, INSIGHTS_AGENT_SYSTEM, LIVE_SCRIPT_SYSTEM, REPLY_AGENT_SYSTEM, VISION_AGENT_SYSTEM } from "./prompts";

export interface BrandVoice {
  tone?: string;
  address_customer_as?: string;
  greeting_bn?: string;
  signoff?: string;
  avoid?: string[];
}

// ---------------- Reply Agent ----------------
export interface ReplyDraft {
  reply: string;
  sources: Array<{ slug: string; title: string }>;
  source: "llm" | "template";
  provider: string | null;
}

export async function draftReply(input: {
  shopId: string; shopName: string; voice: BrandVoice; lang: Lang; conversation: string[]; facts: string[]; aiOff?: boolean; dailyCap?: number;
}): Promise<ReplyDraft> {
  const last = input.conversation.at(-1) ?? "";
  const red = redact(input.conversation.slice(-6).join("\n"));
  const kb = await searchKb(input.shopId, redact(last).text, 3, { aiOff: input.aiOff });
  const prompt = `Shop: ${input.shopName}
Brand voice: ${JSON.stringify(input.voice)}
Customer language: ${input.lang}
Facts from the shop database:
${input.facts.map((f) => "- " + f).join("\n") || "- (none)"}
Policy excerpts:
${kb.map((h) => `[${h.slug}] ${h.content}`).join("\n") || "(none)"}
Conversation (latest last):
${red.text}

Draft the shop's next reply.`;
  const res = await router.run({
    task: "reply", shopId: input.shopId, shopDailyCap: input.dailyCap, system: REPLY_AGENT_SYSTEM, prompt, disabled: input.aiOff,
    schema: z.object({ reply: z.string().min(2).max(800), sources: z.array(z.string()).default([]) }),
  });
  const sources = (res.ok ? kb.filter((h) => (res.data.sources ?? []).includes(h.slug)) : []).map((h) => ({ slug: h.slug, title: h.title }));
  let reply: string;
  if (res.ok) reply = res.data.reply;
  else {
    const greet = input.lang === "en" ? "Thank you for your message." : "ধন্যবাদ আপু, মেসেজের জন্য।";
    const facts = input.facts.slice(0, 2).join(" ");
    reply = `${greet} ${facts} ${input.lang === "en" ? "We will confirm the details shortly." : "বিস্তারিত একটু পরেই জানাচ্ছি।"}`.trim();
  }
  await logRun({
    shopId: input.shopId, agent: "reply", task: "reply", inputRedacted: red.text, output: { reply, sources: sources.map((s) => s.slug) },
    provider: res.ok ? res.provider : null, model: res.ok ? res.model : null, keyAlias: res.ok ? res.keyAlias : null,
    latencyMs: res.latencyMs, fallback: res.ok ? res.fallback : "rules", attempts: res.attempts,
    checks: [{ name: "kb_hits", ok: kb.length > 0, detail: kb.map((h) => `${h.slug} (${h.via.join("+")})`).join(", ") }, { name: "inside_24h_window", ok: true }],
    decision: "auto",
  });
  return { reply, sources, source: res.ok ? "llm" : "template", provider: res.ok ? res.keyAlias : null };
}

// ---------------- Payment Vision Agent ----------------
export const VisionSchema = z.object({
  method: z.enum(["bkash", "nagad", "unknown"]).catch("unknown"),
  trx_id: z.string().nullable().catch(null),
  amount: z.coerce.number().nullable().catch(null),
  sender: z.string().nullable().catch(null),
});

export async function readPaymentScreenshot(shopId: string, image: { mime: string; data: string }, opts: { aiOff?: boolean } = {}) {
  const res = await router.run({
    task: "vision", shopId, system: VISION_AGENT_SYSTEM, disabled: opts.aiOff, temperature: 0,
    prompt: "Extract the payment details from this screenshot.", images: [image], schema: VisionSchema,
  });
  const trx = res.ok && res.data.trx_id ? res.data.trx_id.toUpperCase().replace(/\s+/g, "") : null;
  const valid = !!trx && isValidTrxId(trx);
  const amount = res.ok && res.data.amount != null ? Math.round(res.data.amount) : null;
  const runId = await logRun({
    shopId, agent: "payment_vision", task: "vision", inputRedacted: "[payment screenshot]",
    output: res.ok ? { method: res.data.method, trx_id: trx ? "[TRX]" : null, amount, sender: res.data.sender ? "[PHONE]" : null } : null,
    provider: res.ok ? res.provider : null, model: res.ok ? res.model : null, keyAlias: res.ok ? res.keyAlias : null,
    latencyMs: res.latencyMs, fallback: res.ok ? "none" : "rules", attempts: res.attempts,
    checks: [{ name: "trx_format_valid", ok: valid }, { name: "amount_read", ok: amount != null }],
    decision: valid ? "auto" : "none",
  });
  if (!res.ok || !valid) return { ok: false as const, runId };
  return { ok: true as const, runId, method: res.data.method === "unknown" ? null : res.data.method, trxId: trx!, amount };
}

// ---------------- Content Agent ----------------
export interface ProductFacts {
  code: string; title_bn: string; title_en: string; price: number; colors: string[]; sizes: string[]; category: string;
}

export async function draftPost(input: { shopId: string; shopName: string; voice: BrandVoice; lang: Lang; product: ProductFacts; aiOff?: boolean; dailyCap?: number }) {
  const kb = await searchKb(input.shopId, `${input.product.title_en} ${input.product.category}`, 2, { aiOff: true });
  const prompt = `Shop: ${input.shopName}
Brand voice: ${JSON.stringify(input.voice)}
Language: ${input.lang === "bn" ? "Bangla script" : input.lang === "en" ? "English" : "Banglish (Bangla in Latin letters)"}
Product: ${JSON.stringify({ ...input.product, price: formatTaka(input.product.price) })}
Shop policy notes: ${kb.map((h) => h.content).join(" ").slice(0, 600)}
Write one post.`;
  const res = await router.run({
    task: "caption", shopId: input.shopId, shopDailyCap: input.dailyCap, system: CONTENT_AGENT_SYSTEM, prompt, disabled: input.aiOff, temperature: 0.7,
    schema: z.object({ caption: z.string().min(10).max(1200), hashtags: z.array(z.string()).min(1).max(8), cta: z.string().default("") }),
  });
  const p = input.product;
  const sample = {
    caption: input.lang === "en"
      ? `${p.title_en} (${p.code}) — ${p.colors.join(", ") || "available now"}. Price ${formatTaka(p.price)}. Comment "${p.code}" or message us to order.`
      : `${p.title_bn} (${p.code}) — ${p.colors.join(", ") || "এখন পাওয়া যাচ্ছে"}। দাম ${formatTaka(p.price, "bn")}। অর্ডার করতে কমেন্টে "${p.code}" লিখুন বা ইনবক্স করুন।`,
    hashtags: [`#${input.shopName.replace(/[^A-Za-z]/g, "")}`, `#${p.category.replace(/[^A-Za-z]/g, "")}`],
    cta: "",
  };
  const out = res.ok ? res.data : sample;
  const hashtags = out.hashtags.map((h) => (h.startsWith("#") ? h : "#" + h).replace(/\s+/g, ""));
  await logRun({
    shopId: input.shopId, agent: "content", task: "caption", inputRedacted: `post for ${p.code} (${input.lang})`, output: { ...out, hashtags },
    provider: res.ok ? res.provider : null, model: res.ok ? res.model : null, keyAlias: res.ok ? res.keyAlias : null,
    latencyMs: res.latencyMs, fallback: res.ok ? res.fallback : "rules", attempts: res.attempts,
    checks: [{ name: "has_code", ok: out.caption.includes(p.code) }, { name: "has_price", ok: /৳|taka|টাকা/i.test(out.caption) }],
    decision: "none",
  });
  return { caption: out.caption, hashtags, source: res.ok ? ("llm" as const) : ("sample" as const), provider: res.ok ? res.keyAlias : null };
}

export async function draftLiveScript(input: { shopId: string; shopName: string; voice: BrandVoice; products: ProductFacts[]; aiOff?: boolean }) {
  const res = await router.run({
    task: "caption", shopId: input.shopId, system: LIVE_SCRIPT_SYSTEM, disabled: input.aiOff, temperature: 0.6,
    prompt: `Shop: ${input.shopName}\nVoice: ${JSON.stringify(input.voice)}\nProducts: ${JSON.stringify(input.products.map((p) => ({ code: p.code, name: p.title_bn, price: formatTaka(p.price), colors: p.colors })))}`,
    schema: z.object({ script: z.string().min(20) }),
  });
  const script = res.ok ? res.data.script
    : ["আসসালামু আলাইকুম সবাই, লাইভে স্বাগতম!", ...input.products.map((p) => `${p.code} — ${p.title_bn}, ${p.colors.join("/")}, দাম ${formatTaka(p.price, "bn")}। নিতে চাইলে কমেন্টে ${p.code} লিখুন।`), "কমেন্ট করলে ১৫ মিনিট আপনার জন্য রাখা থাকবে। ধন্যবাদ!"].join("\n");
  await logRun({ shopId: input.shopId, agent: "content", task: "live_script", inputRedacted: `live script for ${input.products.length} products`, output: { length: script.length },
    provider: res.ok ? res.provider : null, keyAlias: res.ok ? res.keyAlias : null, model: res.ok ? res.model : null, latencyMs: res.latencyMs,
    fallback: res.ok ? res.fallback : "rules", attempts: res.attempts, decision: "none" });
  return { script, source: res.ok ? ("llm" as const) : ("sample" as const) };
}

// ---------------- Insights Agent ----------------
export interface DayNumbers {
  ordersToday: number; salesToday: number; sales7: number; salesPrev7: number; awaitingPayment: number; toShip: number; lowStock: string[]; returns30: number; delivered30: number;
}

export async function explainDay(shopId: string, n: DayNumbers, opts: { aiOff?: boolean; dailyCap?: number } = {}) {
  const res = await router.run({
    task: "insights", shopId, shopDailyCap: opts.dailyCap, system: INSIGHTS_AGENT_SYSTEM, disabled: opts.aiOff, temperature: 0.4,
    prompt: `Numbers (taka): ${JSON.stringify(n)}`,
    schema: z.object({ summary: z.string().min(10), actions: z.array(z.string()).length(3) }),
  });
  const change = n.salesPrev7 ? Math.round(((n.sales7 - n.salesPrev7) / n.salesPrev7) * 100) : 0;
  const fallback = {
    summary: `আজ ${n.ordersToday}টি অর্ডার, বিক্রি ${formatTaka(n.salesToday, "bn")}। গত ৭ দিনে বিক্রি ${formatTaka(n.sales7, "bn")} (আগের সপ্তাহের তুলনায় ${change >= 0 ? "+" : ""}${change}%)। ${n.awaitingPayment}টি অর্ডার পেমেন্টের অপেক্ষায়, ${n.toShip}টি পার্সেল পাঠানো বাকি।`,
    actions: [
      n.awaitingPayment ? `পেমেন্টের অপেক্ষায় থাকা ${n.awaitingPayment}টি অর্ডারে রিমাইন্ডার দিন।` : "আজকের নতুন মেসেজগুলোর উত্তর দিন।",
      n.toShip ? `${n.toShip}টি কনফার্মড অর্ডার আজই কুরিয়ারে বুক করুন।` : "পোস্ট স্টুডিওতে একটি নতুন পোস্ট দিন।",
      n.lowStock.length ? `স্টক কম: ${n.lowStock.slice(0, 3).join(", ")} — রিস্টক করুন।` : "জনপ্রিয় পণ্যের স্টক মিলিয়ে নিন।",
    ],
  };
  const out = res.ok ? res.data : fallback;
  await logRun({ shopId, agent: "insights", task: "insights", inputRedacted: JSON.stringify(n), output: out,
    provider: res.ok ? res.provider : null, model: res.ok ? res.model : null, keyAlias: res.ok ? res.keyAlias : null,
    latencyMs: res.latencyMs, fallback: res.ok ? res.fallback : "rules", attempts: res.attempts, decision: "none" });
  return { ...out, source: res.ok ? ("llm" as const) : ("template" as const) };
}

export type { KbHit };
