const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

/** ০-৯ → 0-9 */
export function bnDigitsToLatin(s: string): string {
  return s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

export function latinDigitsToBn(s: string): string {
  return s.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}

/** Indian/Bangladeshi grouping: 100000 → 1,00,000 */
export function groupLakh(n: number): string {
  const neg = n < 0;
  const s = String(Math.abs(Math.round(n)));
  if (s.length <= 3) return (neg ? "-" : "") + s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return (neg ? "-" : "") + rest + "," + last3;
}

export function formatTaka(n: number, locale: "bn" | "en" = "en"): string {
  const g = "৳" + groupLakh(n);
  return locale === "bn" ? latinDigitsToBn(g) : g;
}

/** +8801712345789 → 01XXX-XXX789 */
export function maskPhone(e164: string | null | undefined): string {
  if (!e164) return "—";
  const local = e164.replace(/^\+?88/, "");
  if (local.length < 6) return "XXX";
  return `${local.slice(0, 2)}XXX-XXX${local.slice(-3)}`;
}

export function maskName(name: string | null | undefined): string {
  if (!name) return "—";
  return name
    .split(/\s+/)
    .map((w) => (w.length <= 1 ? w : w[0] + "•".repeat(Math.min(w.length - 1, 4))))
    .join(" ");
}

export const DHAKA_TZ = "Asia/Dhaka";

export function formatDhaka(d: Date | string, opts: Intl.DateTimeFormatOptions = {}, locale = "en"): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
    timeZone: DHAKA_TZ,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    ...opts,
  }).format(date);
}

export function dhakaDateKey(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: DHAKA_TZ }).format(d);
}
