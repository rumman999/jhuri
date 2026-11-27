import { bnDigitsToLatin } from "./text";

export const VALID_BD_MOBILE = /^\+8801[3-9]\d{8}$/;

// 01…, 8801…, +8801… with optional spaces/dashes between digit groups.
const PHONE_CANDIDATE = /(?:\+?\s*88[\s-]*)?0\s*1[\s-]*\d(?:[\s-]*\d){8}/g;

/** Normalises any accepted form to E.164 (+8801XXXXXXXXX), or null when invalid. */
export function normalisePhone(raw: string): string | null {
  const digits = bnDigitsToLatin(raw).replace(/[^\d+]/g, "");
  let local: string | null = null;
  if (/^\+8801\d{9}$/.test(digits)) local = digits.slice(3);
  else if (/^8801\d{9}$/.test(digits)) local = digits.slice(2);
  else if (/^01\d{9}$/.test(digits)) local = digits;
  if (!local) return null;
  const e164 = "+88" + local;
  return VALID_BD_MOBILE.test(e164) ? e164 : null;
}

export interface PhoneMatch {
  raw: string;
  e164: string | null;
  index: number;
}

/** Finds phone-like spans in (digit-normalised) text. Invalid numbers are returned with e164 = null. */
export function findPhones(text: string): PhoneMatch[] {
  const t = bnDigitsToLatin(text);
  const out: PhoneMatch[] = [];
  for (const m of t.matchAll(PHONE_CANDIDATE)) {
    out.push({ raw: m[0], e164: normalisePhone(m[0]), index: m.index ?? 0 });
  }
  return out;
}

// bKash/Nagad TrxIDs: 8–12 uppercase alphanumerics containing at least one letter and one digit.
const TRX_RE = /\b(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*\d)[A-Z0-9]{8,12}\b/g;

export function findTrxIds(text: string): string[] {
  return [...bnDigitsToLatin(text).matchAll(TRX_RE)].map((m) => m[0]);
}

export function isValidTrxId(s: string): boolean {
  return /^(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*\d)[A-Z0-9]{8,12}$/.test(s);
}
