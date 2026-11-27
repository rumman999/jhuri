// Deterministic decisions: payment matching, risk score, courier choice, approval matrix.
import type { Zone } from "./districts";

// ---------------- payment matching ----------------
export interface WalletTx {
  id: string;
  method: "bkash" | "nagad";
  trx_id: string;
  amount: number;
  matched_order_id: string | null;
}

export type PaymentDecision =
  | { status: "verified"; reason: string }
  | { status: "mismatch"; reason: string }
  | { status: "duplicate"; reason: string }
  | { status: "pending"; reason: string };

/** Rule matcher: exact TrxID + exact amount auto-verifies; everything else goes to a human. */
export function decidePayment(input: { orderId: string; due: number; wallet: WalletTx | null; claimedAmount?: number | null }): PaymentDecision {
  const { wallet, due, orderId } = input;
  if (!wallet) return { status: "pending", reason: "TrxID not found in received transactions yet" };
  if (wallet.matched_order_id && wallet.matched_order_id !== orderId) return { status: "duplicate", reason: "TrxID already used for another order" };
  if (wallet.amount !== due) return { status: "mismatch", reason: `Received ৳${wallet.amount}, expected ৳${due}` };
  if (input.claimedAmount != null && input.claimedAmount !== wallet.amount) {
    return { status: "mismatch", reason: `Screenshot shows ৳${input.claimedAmount}, wallet received ৳${wallet.amount}` };
  }
  return { status: "verified", reason: "Exact TrxID and amount match" };
}

// ---------------- risk score ----------------
export interface RiskInput {
  shopReturnRate: number; // 0..1, shop-level
  customerReturns: number;
  unreachableCount: number;
  address: string | null;
  isFirstOrder: boolean;
  paymentMode: "prepaid" | "cod" | "cod_advance";
  orderTotal: number;
}

export interface RiskResult {
  score: number; // 0..100
  level: "low" | "medium" | "high";
  reasons: Array<{ factor: string; points: number; detail: string }>;
}

/** Transparent formula. Names and districts are deliberately not inputs (fairness). Advises, never blocks. */
export function riskScore(i: RiskInput): RiskResult {
  const reasons: RiskResult["reasons"] = [];
  const base = Math.min(15, Math.round(i.shopReturnRate * 100 * 0.5));
  reasons.push({ factor: "shop_return_rate", points: base, detail: `Shop return rate ${(i.shopReturnRate * 100).toFixed(0)}%` });
  const ret = Math.min(20, i.customerReturns * 10);
  if (ret) reasons.push({ factor: "past_returns", points: ret, detail: `${i.customerReturns} past return(s) with this shop` });
  const unr = Math.min(30, i.unreachableCount * 15);
  if (unr) reasons.push({ factor: "unreachable_phone", points: unr, detail: `Phone unreachable ${i.unreachableCount} time(s)` });
  const a = (i.address ?? "").toLowerCase();
  const parts = [/(house|flat|basa|বাসা|ফ্ল্যাট|holding|plot|block)/, /(road|lane|rd|রোড|লেন|sector|avenue)/, /[a-zঀ-৿]{3,}/].filter((re) => re.test(a)).length;
  const addr = a.length < 8 ? 20 : parts >= 3 ? 0 : parts === 2 ? 5 : 10;
  if (addr) reasons.push({ factor: "address_completeness", points: addr, detail: a.length < 8 ? "Address missing or very short" : "Address lacks house/road details" });
  const cod = i.isFirstOrder && i.paymentMode === "cod" ? Math.min(25, Math.round(i.orderTotal / 200)) : 0;
  if (cod) reasons.push({ factor: "first_order_cod_value", points: cod, detail: `First order, cash on delivery ৳${i.orderTotal}` });
  const score = Math.min(100, reasons.reduce((s, r) => s + r.points, 0));
  return { score, level: score >= 60 ? "high" : score >= 30 ? "medium" : "low", reasons };
}

// ---------------- courier choice ----------------
export type Courier = "pathao" | "steadfast" | "redx";
export const COURIERS: Courier[] = ["pathao", "steadfast", "redx"];

/** Simulated courier rate cards (editable in a real integration). */
export const COURIER_FEES: Record<Courier, Record<Zone, number>> = {
  pathao: { inside_dhaka: 70, sub_dhaka: 110, outside_dhaka: 130 },
  steadfast: { inside_dhaka: 70, sub_dhaka: 100, outside_dhaka: 130 },
  redx: { inside_dhaka: 75, sub_dhaka: 100, outside_dhaka: 125 },
};

export interface CourierStats {
  courier: Courier;
  delivered: number;
  returned: number;
}

export function chooseCourier(zone: Zone, stats: CourierStats[]): { courier: Courier; fee: number; rate: number; reason: string; ranked: Array<{ courier: Courier; fee: number; rate: number; score: number }> } {
  const ranked = COURIERS.map((c) => {
    const s = stats.find((x) => x.courier === c);
    const n = (s?.delivered ?? 0) + (s?.returned ?? 0);
    const rate = n ? (s!.delivered + 1) / (n + 2) : 0.85; // smoothed delivery rate
    const fee = COURIER_FEES[c][zone];
    return { courier: c, fee, rate, score: rate * 100 - fee * 0.2, n };
  }).sort((a, b) => b.score - a.score);
  const best = ranked[0];
  const cheaper = ranked.filter((r) => r.fee < best.fee);
  const label = best.courier[0].toUpperCase() + best.courier.slice(1);
  const zoneLabel = zone.replace("_", " ");
  const reason = best.n
    ? `${label}: ${Math.round(best.rate * 100)}% of your past ${best.n} parcels delivered, ৳${best.fee} ${zoneLabel}${cheaper.length ? ` (cheaper options deliver less reliably)` : ""}`
    : `${label}: lowest fee for ${zoneLabel} (৳${best.fee}); no past parcels yet`;
  return { courier: best.courier, fee: best.fee, rate: best.rate, reason, ranked: ranked.map(({ n: _n, ...r }) => r) };
}

// ---------------- approval matrix ----------------
export const AUTO_BOOK_LIMIT = 10000;

export type ApprovalAction =
  | "payment_mismatch" | "payment_duplicate" | "cancel_after_confirm" | "refund" | "payout"
  | "high_value_order" | "high_risk" | "marketing";

export function needsApprovalForOrder(total: number, risk: RiskResult, limit = AUTO_BOOK_LIMIT): ApprovalAction | null {
  if (total > limit) return "high_value_order";
  if (risk.level === "high") return "high_risk";
  return null;
}

export function canAutoBook(total: number, risk: RiskResult, limit = AUTO_BOOK_LIMIT): boolean {
  return total <= limit && risk.level === "low";
}

// ---------------- messaging window ----------------
export type Channel = "facebook_comment" | "messenger" | "whatsapp";

export function windowState(channel: Channel, lastCustomerMsgAt: Date | null, now: Date): { open: boolean; hoursLeft: number } {
  if (!lastCustomerMsgAt) return { open: false, hoursLeft: 0 };
  const ms = 24 * 3600000 - (now.getTime() - lastCustomerMsgAt.getTime());
  return { open: ms > 0, hoursLeft: Math.max(0, Math.floor(ms / 3600000)) };
}

/** Messenger/WhatsApp: free-form only inside 24h. Outside, WhatsApp needs an approved template; Messenger is blocked. */
export function outboundDecision(channel: Channel, open: boolean, hasTemplate: boolean): "sent" | "blocked_window" {
  if (open) return "sent";
  if (channel === "whatsapp" && hasTemplate) return "sent";
  return "blocked_window";
}
