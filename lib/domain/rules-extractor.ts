import { detectDistrict, type Zone } from "./districts";
import { findPhones } from "./phone";
import { bnDigitsToLatin } from "./text";

export const INTENTS = [
  "order",
  "price_query",
  "delivery_query",
  "payment_claim",
  "tracking_query",
  "cancel_request",
  "address_info",
  "other",
] as const;
export type Intent = (typeof INTENTS)[number];
export type Lang = "bn" | "en" | "banglish";

export interface ExtractedFields {
  lang: Lang;
  intent: Intent;
  product_code: string | null;
  color: string | null;
  size: string | null;
  qty: number | null;
  name: string | null;
  phone: string | null; // E.164 or null
  address: string | null;
  district: string | null;
  zone: Zone | null;
}

const COLOURS: Array<[string, string[]]> = [
  ["red", ["lal", "laal", "red", "লাল"]],
  ["black", ["kalo", "black", "কালো"]],
  ["blue", ["nil", "neel", "blue", "নীল"]],
  ["green", ["sobuj", "shobuj", "green", "সবুজ"]],
  ["yellow", ["holud", "yellow", "হলুদ"]],
  ["pink", ["golapi", "pink", "গোলাপি", "গোলাপী"]],
  ["white", ["sada", "shada", "white", "সাদা"]],
  ["purple", ["beguni", "purple", "বেগুনি", "বেগুনী"]],
  ["orange", ["komla", "orange", "কমলা"]],
  ["maroon", ["maroon", "meroon", "মেরুন"]],
  ["grey", ["ash", "grey", "gray", "ছাই"]],
  ["brown", ["khoyeri", "brown", "বাদামী", "বাদামি"]],
  ["golden", ["golden", "sonali", "সোনালি", "সোনালী"]],
  ["cream", ["cream", "off white", "ক্রিম"]],
];

const QTY_WORDS: Array<[number, string[]]> = [
  [1, ["ekta", "akta", "ekti", "একটা", "একটি", "one", "single"]],
  [2, ["duita", "duto", "duiti", "দুইটা", "দুটো", "দুইটি", "two"]],
  [3, ["tinta", "tinti", "তিনটা", "তিনটি", "three"]],
  [4, ["charta", "charti", "চারটা", "চারটি", "four"]],
  [5, ["pachta", "panchta", "পাঁচটা", "পাঁচটি", "five"]],
];

const SIZES = ["xxl", "xl", "xs", "s", "m", "l", "free size", "250g", "500g", "1kg", "2kg", "half kg"];

const BANGLISH_MARKERS = /\b(apu|apa|vai|bhai|koto|nibo|nebo|lagbe|chai|korsi|korchi|den|dén|ache|ase|kobe|pabo|ta|ti|ki|jabe|hobe|dam|daam|korte|pathaisi|dicchi|diyechi|korbo|pls|plz)\b/i;

const has = (t: string, words: string[]) =>
  words.some((w) => (/[ঀ-৿]/.test(w) ? t.includes(w) : new RegExp(`(^|[^a-z])${w}([^a-z]|$)`, "i").test(t)));

export function detectLang(text: string): Lang {
  const letters = bnDigitsToLatin(text).replace(/[\s\d\p{P}+]/gu, "");
  if (!letters) return "banglish";
  const bn = (letters.match(/[ঀ-৿]/g) ?? []).length;
  if (bn / letters.length > 0.3) return "bn";
  return BANGLISH_MARKERS.test(text) ? "banglish" : "en";
}

export function detectIntent(text: string, hasCode: boolean, hasPhone: boolean, hasDistrict: boolean): Intent {
  const t = text.toLowerCase();
  if (has(t, ["cancel", "batil", "বাতিল", "lagbe na", "লাগবে না"])) return "cancel_request";
  if (has(t, ["bkash korsi", "bkash korchi", "payment korsi", "taka pathaisi", "pathaisi", "send korsi", "পাঠাইছি", "পাঠিয়েছি", "বিকাশ করছি", "বিকাশ করেছি"]) || /\b(bkash|nagad)\b.*\b(korsi|korchi|done|sent|diyechi)\b/i.test(t)) return "payment_claim";
  if (has(t, ["kobe pabo", "parcel kobe", "kothay ache", "tracking", "কবে পাবো", "পার্সেল কোথায়", "delivery kobe"])) return "tracking_query";
  const wantsToBuy = has(t, ["nibo", "nebo", "lagbe", "chai", "order", "confirm", "নিবো", "নেবো", "লাগবে", "চাই", "অর্ডার"]);
  if (hasCode && wantsToBuy) return "order";
  if (has(t, ["delivery charge", "delivery koto", "ডেলিভারি চার্জ", "charge koto"])) return wantsToBuy ? "order" : "delivery_query";
  if (/^\s*pp\s*\??\s*$/i.test(t) || has(t, ["dam koto", "daam koto", "price", "দাম", "koto taka", "কত টাকা", "price den"])) return "price_query";
  if (wantsToBuy) return "order";
  if (hasPhone || has(t, ["ঠিকানা", "address", "thikana"]) || (hasDistrict && /\d/.test(t))) return "address_info";
  return "other";
}

const NAME_STOP = /\b(apu|apa|vai|bhai|nibo|lagbe|chai|order|please|plz|ta|ti|house|road|price|dam)\b|[0-9]/i;

/** Rule-based extractor. Used as the fallback when every LLM provider fails, and as a cross-check. */
export function extractRules(input: string): ExtractedFields {
  const text = bnDigitsToLatin(input).trim();
  const lower = text.toLowerCase();

  const code = text.match(/\b([A-Za-z]{2,3})[- ]?(\d{1,3})\b/);
  const product_code = code ? `${code[1].toUpperCase()}-${code[2]}` : null;

  let color: string | null = null;
  for (const [c, words] of COLOURS) if (has(lower, words)) { color = c; break; }

  let size: string | null = null;
  for (const s of SIZES) {
    if (new RegExp(`(^|[^a-z0-9])${s}([^a-z0-9]|$)`, "i").test(lower) && !(s.length === 1 && !/size/i.test(lower))) { size = s.toUpperCase(); break; }
  }

  let qty: number | null = null;
  const q = lower.match(/(\d{1,2})\s*(ta|ti|টা|টি|pcs?|piece|pis)\b/) ?? lower.match(/(\d{1,2})\s*(টা|টি)/);
  if (q) qty = Number(q[1]);
  else for (const [n, words] of QTY_WORDS) if (has(lower, words)) { qty = n; break; }

  const phones = findPhones(text);
  const valid = phones.find((p) => p.e164);
  const phone = valid?.e164 ?? null;

  let name: string | null = null;
  const named = text.match(/(?:name|nam|নাম)\s*[:：-]?\s*([A-Za-zঀ-৿ .]{2,40}?)(?=[,\n।]|$)/i);
  if (named) name = named[1].trim();
  else if (phones[0]) {
    const before = text.slice(0, phones[0].index).split(/[,.\n।]/).map((s) => s.trim()).filter(Boolean);
    const cand = before.at(-1);
    if (cand && cand.split(/\s+/).length <= 3 && !NAME_STOP.test(cand)) name = cand;
  }

  let address: string | null = null;
  const addrLabel = text.match(/(?:ঠিকানা|address|thikana)\s*[:：-]?\s*(.+)$/i);
  if (addrLabel) address = addrLabel[1].trim();
  else if (phones[0]) {
    const after = text.slice(phones[0].index + phones[0].raw.length).replace(/^[\s,.;:-]+/, "").trim();
    if (after.length >= 4) address = after;
  }

  const loc = detectDistrict(address ?? text);
  if (!address && loc) {
    const seg = text.split(/[,\n।]/).map((x) => x.trim()).find((x) => x.toLowerCase().includes(loc.matched));
    if (seg && seg.length >= 4 && !/\b(nibo|lagbe|chai|koto)\b/i.test(seg)) address = seg;
  }
  const intent = detectIntent(text, !!product_code, phones.length > 0, !!loc);

  return {
    lang: detectLang(input),
    intent,
    product_code,
    color,
    size,
    qty: qty ?? (intent === "order" && product_code ? 1 : null),
    name,
    phone,
    address,
    district: loc?.district ?? null,
    zone: loc?.zone ?? null,
  };
}
