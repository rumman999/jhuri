import { z } from "zod";
import { INTENTS } from "@/lib/domain/rules-extractor";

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

