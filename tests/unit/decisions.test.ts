import { describe, expect, it } from "vitest";
import { chooseCourier, decidePayment, outboundDecision, riskScore, windowState } from "@/lib/domain/decisions";

const wallet = (amount: number, matched: string | null = null) => ({ id: "w", method: "bkash" as const, trx_id: "CK72HZ9QW4", amount, matched_order_id: matched });

describe("payment matcher", () => {
  it("exact TrxID + amount → verified", () => expect(decidePayment({ orderId: "o1", due: 1920, wallet: wallet(1920) }).status).toBe("verified"));
  it("different amount → mismatch", () => expect(decidePayment({ orderId: "o1", due: 1780, wallet: wallet(1500) }).status).toBe("mismatch"));
  it("TrxID used by another order → duplicate", () => expect(decidePayment({ orderId: "o2", due: 1920, wallet: wallet(1920, "o1") }).status).toBe("duplicate"));
  it("unknown TrxID → pending", () => expect(decidePayment({ orderId: "o1", due: 1920, wallet: null }).status).toBe("pending"));
  it("screenshot amount contradicting the wallet → mismatch", () => expect(decidePayment({ orderId: "o1", due: 1920, wallet: wallet(1920), claimedAmount: 1500 }).status).toBe("mismatch"));
  it("re-submitting the same TrxID for the same order stays verified", () => expect(decidePayment({ orderId: "o1", due: 1920, wallet: wallet(1920, "o1") }).status).toBe("verified"));
});

describe("risk score fairness", () => {
  it("identical history, different names/districts → identical score", () => {
    // names and districts are not even inputs; the address shape is identical
    const a = riskScore({ shopReturnRate: 0.12, customerReturns: 1, unreachableCount: 1, address: "House 4, Road 2, Mirpur 11", isFirstOrder: false, paymentMode: "cod", orderTotal: 2400 });
    const b = riskScore({ shopReturnRate: 0.12, customerReturns: 1, unreachableCount: 1, address: "House 4, Road 2, Sadar Road", isFirstOrder: false, paymentMode: "cod", orderTotal: 2400 });
    expect(a).toEqual(b);
  });
  it("explains every point", () => {
    const r = riskScore({ shopReturnRate: 0.2, customerReturns: 2, unreachableCount: 2, address: "", isFirstOrder: true, paymentMode: "cod", orderTotal: 5000 });
    expect(r.score).toBe(Math.min(100, r.reasons.reduce((s, x) => s + x.points, 0))); // capped at 100
    expect(r.level).toBe("high");
  });
});

describe("courier choice", () => {
  it("prefers the reliable courier, with a reason", () => {
    const c = chooseCourier("inside_dhaka", [{ courier: "steadfast", delivered: 18, returned: 1 }, { courier: "pathao", delivered: 5, returned: 4 }]);
    expect(c.courier).toBe("steadfast");
    expect(c.reason).toMatch(/Steadfast/);
  });
});

describe("messaging window", () => {
  const now = new Date("2026-11-27T12:00:00Z");
  it("open within 24h", () => expect(windowState("messenger", new Date("2026-11-27T01:00:00Z"), now).open).toBe(true));
  it("Messenger outside window → blocked", () => expect(outboundDecision("messenger", false, true)).toBe("blocked_window"));
  it("WhatsApp outside window with template → sent", () => expect(outboundDecision("whatsapp", false, true)).toBe("sent"));
  it("WhatsApp outside window without template → blocked", () => expect(outboundDecision("whatsapp", false, false)).toBe("blocked_window"));
});
