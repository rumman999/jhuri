import { findPhones, findTrxIds } from "./phone";
import { bnDigitsToLatin } from "./text";

export interface Redacted {
  text: string;
  /** token → original span, e.g. "[PHONE_1]" → "01712345678" */
  tokens: Record<string, string>;
  phones: string[]; // E.164 of valid phones, in order
  trxIds: string[];
}

// house/flat/বাসা/ফ্ল্যাট/plot/holding followed by a number-ish token
const HOUSE_RE = /\b(house|h|flat|plot|holding|bari|basa)\s*(?:no\.?|#|:)?\s*([0-9]+[a-z]?(?:\/[0-9a-z]+)?)/gi;
const HOUSE_BN_RE = /(বাসা|বাড়ি|ফ্ল্যাট|ফ্ল্যাট|হোল্ডিং|প্লট)\s*(?:নং|নম্বর|:)?\s*([0-9]+[a-zA-Z]?)/g;

/**
 * Normalises Bangla digits, then replaces phones, TrxIDs and house/flat numbers with reversible
 * tokens. Only the redacted text ever leaves the server or is stored in agent_runs.
 */
export function redact(input: string): Redacted {
  let text = bnDigitsToLatin(input);
  const tokens: Record<string, string> = {};
  const phones: string[] = [];
  let p = 0;
  for (const m of findPhones(text).sort((a, b) => b.raw.length - a.raw.length)) {
    if (!text.includes(m.raw)) continue;
    const tok = `[PHONE_${++p}]`;
    tokens[tok] = m.raw;
    if (m.e164) phones.push(m.e164);
    text = text.split(m.raw).join(tok);
  }
  const trxIds: string[] = [];
  let t = 0;
  for (const id of findTrxIds(text)) {
    if (/^PHONE_\d+$/.test(id) || !text.includes(id)) continue;
    const tok = `[TRX_${++t}]`;
    tokens[tok] = id;
    trxIds.push(id);
    text = text.split(id).join(tok);
  }
  let h = 0;
  const houseSub = (full: string, _word: string, num: string) => {
    const tok = `[HOUSE_${++h}]`;
    tokens[tok] = num;
    return full.replace(num, tok);
  };
  text = text.replace(HOUSE_RE, houseSub).replace(HOUSE_BN_RE, houseSub);
  return { text, tokens, phones, trxIds };
}

/** Puts original values back into an LLM output field. */
export function restore(value: string | null | undefined, tokens: Record<string, string>): string | null {
  if (value == null) return null;
  return value.replace(/\[(PHONE|TRX|HOUSE)_\d+\]/g, (tok) => tokens[tok] ?? tok);
}

/** Defence in depth before persisting: anything that still looks like a phone or TrxID is masked. */
export function scrubForLog(s: string): string {
  let out = bnDigitsToLatin(s);
  for (const m of findPhones(out)) out = out.split(m.raw).join("[PHONE]");
  for (const id of findTrxIds(out)) out = out.split(id).join("[TRX]");
  return out;
}
