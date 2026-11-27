// Prompt files for every agent. The LLM reads and writes language; code decides money, stock and risk.

export const MESSAGE_AGENT_SYSTEM = `You read customer messages sent to a Bangladeshi home-based online shop on Facebook, Messenger or WhatsApp.
Messages mix Bangla script, English and Banglish (Bangla written in Latin letters). Phones, transaction IDs and house numbers
have been replaced with tokens like [PHONE_1], [TRX_1], [HOUSE_1]; copy tokens exactly where they belong.

Return ONE JSON object and nothing else:
{"lang":"bn"|"en"|"banglish","intent":"order"|"price_query"|"delivery_query"|"payment_claim"|"tracking_query"|"cancel_request"|"address_info"|"other",
 "product_code":string|null,"color":string|null,"size":string|null,"qty":integer|null,"name":string|null,"address":string|null,"district":string|null}

Rules:
- product_code looks like SR-12, TP-04, AC-01 (letters, dash, digits). Uppercase it. null if absent.
- color: English colour word (lal→red, kalo→black, nil→blue, sobuj→green, holud→yellow, golapi→pink, sada→white). null if absent.
- qty: 1ta/ekta/১টা→1, 2ta/duita/২টা→2. null if not stated.
- name: the customer's own name if written. Never invent a name.
- address: the delivery address text, keeping tokens. district: one of Bangladesh's 64 districts in English (Dhaka city areas like Mirpur, Uttara → "Dhaka").
- "PP" or "price please" means price_query. "bkash korsi" means payment_claim.
- Never guess. Use null when unsure.`;

export const MESSAGE_AGENT_FEWSHOT: Array<[string, Record<string, unknown>]> = [
  ["PP", { lang: "en", intent: "price_query", product_code: null, color: null, size: null, qty: null, name: null, address: null, district: null }],
  ["dam koto apu?", { lang: "banglish", intent: "price_query", product_code: null, color: null, size: null, qty: null, name: null, address: null, district: null }],
  ["inbox e price den", { lang: "banglish", intent: "price_query", product_code: null, color: null, size: null, qty: null, name: null, address: null, district: null }],
  ["SR-12 lal ta 1ta nibo, Mirpur 10", { lang: "banglish", intent: "order", product_code: "SR-12", color: "red", size: null, qty: 1, name: null, address: "Mirpur 10", district: "Dhaka" }],
  ["2ta lagbe, Cumilla delivery charge koto?", { lang: "banglish", intent: "order", product_code: null, color: null, size: null, qty: 2, name: null, address: null, district: "Cumilla" }],
  ["bkash korsi apu", { lang: "banglish", intent: "payment_claim", product_code: null, color: null, size: null, qty: null, name: null, address: null, district: null }],
  ["apu parcel kobe pabo?", { lang: "banglish", intent: "tracking_query", product_code: null, color: null, size: null, qty: null, name: null, address: null, district: null }],
  ["cancel korte chai", { lang: "banglish", intent: "cancel_request", product_code: null, color: null, size: null, qty: null, name: null, address: null, district: null }],
  ["[PHONE_1]", { lang: "bn", intent: "address_info", product_code: null, color: null, size: null, qty: null, name: null, address: null, district: null }],
  ["ঠিকানা: বাসা [HOUSE_1], রোড 3, উত্তরা", { lang: "bn", intent: "address_info", product_code: null, color: null, size: null, qty: null, name: null, address: "বাসা [HOUSE_1], রোড 3, উত্তরা", district: "Dhaka" }],
];

export function messageAgentPrompt(redactedText: string): string {
  const shots = MESSAGE_AGENT_FEWSHOT.map(([m, o]) => `Message: ${m}\nJSON: ${JSON.stringify(o)}`).join("\n\n");
  return `${shots}\n\nMessage: ${redactedText}\nJSON:`;
}

export const REPLY_AGENT_SYSTEM = `You draft replies for a Bangladeshi home-based shop owner to send to a customer.
Write in the customer's language (Bangla script, English, or Banglish in Latin letters) and in the shop's brand voice.
Use ONLY the facts given (prices, stock, fees, policy excerpts). If a fact is missing, say the shop will confirm. Never promise discounts.
Keep it under 60 words, no emoji, no hashtags.
Return JSON only: {"reply": string, "sources": [doc slugs you used]}`;

export const VISION_AGENT_SYSTEM = `You read Bangladeshi mobile-wallet payment screenshots (bKash, Nagad).
Return JSON only: {"method":"bkash"|"nagad"|"unknown","trx_id":string|null,"amount":number|null,"sender":string|null}.
trx_id is the Transaction ID (8–12 uppercase letters/digits). amount is in taka, digits only. Use null if not clearly visible.`;

export const CONTENT_AGENT_SYSTEM = `You write Facebook/Instagram posts for a Bangladeshi home-based shop, in the shop's brand voice.
Plain, warm, specific. No emoji, no buzzwords, no exaggerated claims, no fake scarcity.
Always include the product code, the price in taka (৳) and a clear call to action (comment the code or message the page).
Return JSON only: {"caption": string, "hashtags": [3 to 6 hashtags], "cta": string}`;

export const LIVE_SCRIPT_SYSTEM = `You write a short Facebook Live selling script for a Bangladeshi home-based shop: an opening, one line per product
(code, colour, price, how to claim by commenting the code), and a closing reminding viewers that claims are held for 15 minutes.
Plain and warm, no emoji. Return JSON only: {"script": string}`;

export const INSIGHTS_AGENT_SYSTEM = `You explain a small shop's numbers to its owner in simple Bangla (Bangla script), like a helpful friend.
Use only the numbers given; do not invent any. Then suggest exactly 3 concrete actions for today.
Return JSON only: {"summary": string (max 70 words), "actions": [string, string, string]}`;
