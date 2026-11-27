import "server-only";
import { z } from "zod";
import { router } from "@/lib/ai";
import { asService } from "@/lib/db";
import { detectDistrict, isKnownDistrict, zoneForDistrict, type Zone } from "@/lib/domain/districts";
import { redact, restore } from "@/lib/domain/redact";
import { extractRules, INTENTS, type ExtractedFields, type Intent, type Lang } from "@/lib/domain/rules-extractor";
import { logRun, type Check } from "./log";
import { MESSAGE_AGENT_SYSTEM, messageAgentPrompt } from "./prompts";

const nullableStr = z.string().trim().min(1).nullable().catch(null);

export const MessageAgentSchema = z.object({
  lang: z.enum(["bn", "en", "banglish"]),
  intent: z.enum(INTENTS),
  product_code: nullableStr,
  color: nullableStr,
  size: nullableStr,
  qty: z.coerce.number().int().min(1).max(50).nullable().catch(null),
  name: nullableStr,
  address: nullableStr,
  district: nullableStr,
});

export interface VariantMatch {
  variant_id: string;
  product_id: string;
  code: string;
  title_en: string;
  title_bn: string;
  color: string | null;
  size: string | null;
  price: number;
  available: number;
}

export interface Extraction {
  fields: ExtractedFields;
  variant: VariantMatch | null;
  checks: Check[];
  confidence: number; // computed from checks, never self-reported
  source: "llm" | "rules";
  provider: string | null;
  keyAlias: string | null;
  runId: string;
}

const COLOUR_ALIASES: Record<string, string> = { lal: "red", kalo: "black", nil: "blue", neel: "blue", sobuj: "green", holud: "yellow", golapi: "pink", sada: "white", beguni: "purple" };

async function findVariant(shopId: string, code: string | null, color: string | null, size: string | null): Promise<{ codeExists: boolean; match: VariantMatch | null; options: VariantMatch[] }> {
  if (!code) return { codeExists: false, match: null, options: [] };
  const rows = await asService((tx) =>
    tx.query<VariantMatch>(
      `select v.id variant_id, p.id product_id, p.code, p.title_en, p.title_bn, v.color, v.size, v.price,
              (v.stock_qty - v.reserved_qty) available
       from products p join variants v on v.product_id = p.id
       where p.shop_id = $1 and upper(p.code) = upper($2) and p.status = 'active'
       order by v.price, v.color nulls first`,
      [shopId, code],
    ),
  );
  if (!rows.length) return { codeExists: false, match: null, options: [] };
  const c = color ? COLOUR_ALIASES[color.toLowerCase()] ?? color.toLowerCase() : null;
  const s = size?.toUpperCase() ?? null;
  const candidates = rows.filter((r) => (!c || r.color === c) && (!s || r.size?.toUpperCase() === s));
  const match = candidates.find((r) => r.available > 0) ?? candidates[0] ?? (rows.length === 1 ? rows[0] : null);
  return { codeExists: true, match, options: rows };
}

/**
 * Extraction pipeline: normalise digits → regex phone/TrxID → tokenise PII → ONE LLM call →
 * Zod → restore tokens → code validates everything that matters. Falls back to rules when every
 * provider fails, so order capture never shows invented data.
 */
export async function extractOrderFields(shopId: string, text: string, opts: { aiOff?: boolean; dailyCap?: number } = {}): Promise<Extraction> {
  const red = redact(text);
  const rules = extractRules(text);
  const res = await router.run({
    task: "extraction",
    shopId,
    shopDailyCap: opts.dailyCap,
    system: MESSAGE_AGENT_SYSTEM,
    prompt: messageAgentPrompt(red.text),
    schema: MessageAgentSchema,
    temperature: 0,
    disabled: opts.aiOff,
  });

  let fields: ExtractedFields;
  if (res.ok) {
    const d = res.data;
    const address = restore(d.address, red.tokens);
    const districtFromLlm = d.district && isKnownDistrict(d.district) ? d.district : null;
    const loc = detectDistrict(address ?? text);
    const district = loc?.district ?? districtFromLlm ?? rules.district;
    const zone: Zone | null = loc?.zone ?? (district ? zoneForDistrict(district) : null);
    fields = {
      lang: d.lang as Lang,
      intent: d.intent as Intent,
      product_code: d.product_code?.toUpperCase().replace(/\s+/g, "") ?? rules.product_code,
      color: d.color ? COLOUR_ALIASES[d.color.toLowerCase()] ?? d.color.toLowerCase() : rules.color,
      size: d.size ?? rules.size,
      qty: d.qty ?? rules.qty,
      name: restore(d.name, red.tokens) ?? rules.name,
      phone: red.phones[0] ?? null, // code decides the phone, never the model
      address: address ?? rules.address,
      district,
      zone,
    };
  } else {
    fields = rules;
  }

  const { codeExists, match } = await findVariant(shopId, fields.product_code, fields.color, fields.size);
  const qty = fields.qty ?? 1;
  const checks: Check[] = [
    { name: "code_exists", ok: codeExists, detail: fields.product_code ?? "no code" },
    { name: "variant_in_stock", ok: !!match && match.available >= qty, detail: match ? `${match.available} available` : "no matching variant" },
    { name: "phone_valid", ok: !!fields.phone, detail: fields.phone ? "valid BD mobile" : "missing or invalid" },
    { name: "district_known", ok: isKnownDistrict(fields.district), detail: fields.district ?? "unknown" },
  ];
  const confidence = Math.round((checks.filter((c) => c.ok).length / checks.length) * 100);

  const runId = await logRun({
    shopId,
    agent: "message",
    task: "extraction",
    inputRedacted: red.text,
    output: { ...fields, phone: fields.phone ? "[PHONE]" : null, name: fields.name ? "[NAME]" : null, address: fields.address ? "[ADDRESS]" : null, confidence },
    provider: res.ok ? res.provider : "rules",
    model: res.ok ? res.model : null,
    keyAlias: res.ok ? res.keyAlias : null,
    latencyMs: res.latencyMs,
    fallback: res.ok ? res.fallback : "rules",
    attempts: res.attempts,
    checks,
    decision: "auto",
  });

  return { fields, variant: match, checks, confidence, source: res.ok ? "llm" : "rules", provider: res.ok ? res.keyAlias : null, keyAlias: res.ok ? res.keyAlias : null, runId };
}
