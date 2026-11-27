import { describe, expect, it } from "vitest";
import { normalisePhone, findTrxIds, isValidTrxId } from "@/lib/domain/phone";
import { redact, restore, scrubForLog } from "@/lib/domain/redact";
import { extractRules } from "@/lib/domain/rules-extractor";
import { bnDigitsToLatin, groupLakh, maskPhone, formatTaka } from "@/lib/domain/text";
import { detectDistrict } from "@/lib/domain/districts";

describe("phone normaliser", () => {
  it.each([
    ["01712345678", "+8801712345678"],
    ["8801712345678", "+8801712345678"],
    ["+8801712345678", "+8801712345678"],
    ["+880 1712-345678", "+8801712345678"],
    ["০১৭১২৩৪৫৬৭৮", "+8801712345678"],
    ["01৭১২৩৪৫৬৭৮", "+8801712345678"],
  ])("%s → %s", (raw, want) => expect(normalisePhone(raw)).toBe(want));
  it.each(["01212345678", "0171234567", "017123456789", "+447911123456", "abc"])("rejects %s", (raw) => expect(normalisePhone(raw)).toBeNull());
});

describe("text helpers", () => {
  it("converts Bangla digits", () => expect(bnDigitsToLatin("০১২৩৪৫৬৭৮৯")).toBe("0123456789"));
  it("groups lakh", () => {
    expect(groupLakh(100000)).toBe("1,00,000");
    expect(groupLakh(1920)).toBe("1,920");
    expect(groupLakh(12345678)).toBe("1,23,45,678");
    expect(formatTaka(1920, "bn")).toBe("৳১,৯২০");
  });
  it("masks phones as 01XXX-XXX789", () => expect(maskPhone("+8801712345789")).toBe("01XXX-XXX789"));
});

describe("TrxID", () => {
  it("finds 8–12 uppercase alphanumerics with a letter and a digit", () => {
    expect(findTrxIds("TrxID CK72HZ9QW4 paid")).toEqual(["CK72HZ9QW4"]);
    expect(findTrxIds("ORDER CONFIRMED 12345678")).toEqual([]);
    expect(isValidTrxId("DM48PQ2XT7")).toBe(true);
    expect(isValidTrxId("dm48pq2xt7")).toBe(false);
  });
});

describe("PII redaction before the LLM", () => {
  const msg = "apu SR-12 lal ta 1ta nibo. Rahima, 01৭১২৩৪৫৬৭৮, house 12 road 5 Mirpur 10 Dhaka";
  it("tokenises phone and house number, reversibly", () => {
    const r = redact(msg);
    expect(r.text).not.toMatch(/017123/);
    expect(r.text).toContain("[PHONE_1]");
    expect(r.text).toContain("house [HOUSE_1]");
    expect(r.phones).toEqual(["+8801712345678"]);
    expect(restore("house [HOUSE_1] road 5", r.tokens)).toBe("house 12 road 5");
  });
  it("tokenises TrxIDs", () => {
    const r = redact("bkash korsi TrxID CK72HZ9QW4");
    expect(r.text).toContain("[TRX_1]");
    expect(r.trxIds).toEqual(["CK72HZ9QW4"]);
  });
  it("scrubs anything left before logging", () => expect(scrubForLog("call 01812345678 trx CK72HZ9QW4")).toBe("call [PHONE] trx [TRX]"));
});

describe("rule-based fallback extractor (few-shot set)", () => {
  it("reads the demo message", () => {
    const r = extractRules("apu SR-12 lal ta 1ta nibo. Rahima, 01৭১২৩৪৫৬৭৮, house 12 road 5 Mirpur 10 Dhaka");
    expect(r).toMatchObject({ intent: "order", lang: "banglish", product_code: "SR-12", color: "red", qty: 1, name: "Rahima", phone: "+8801712345678", district: "Dhaka", zone: "inside_dhaka" });
  });
  it.each([
    ["PP", "price_query"],
    ["dam koto apu?", "price_query"],
    ["inbox e price den", "price_query"],
    ["SR-12 lal ta 1ta nibo, Mirpur 10", "order"],
    ["2ta lagbe, Cumilla delivery charge koto?", "order"],
    ["bkash korsi apu", "payment_claim"],
    ["apu parcel kobe pabo?", "tracking_query"],
    ["cancel korte chai", "cancel_request"],
    ["01৮১২৩৪৫৬৭৮", "address_info"],
    ["ঠিকানা: বাসা ৭, রোড ৩, উত্তরা", "address_info"],
  ])("%s → %s", (m, intent) => expect(extractRules(m).intent).toBe(intent));
  it("Bangla quantities and colours", () => {
    expect(extractRules("SR-03 নীল ২টা লাগবে").qty).toBe(2);
    expect(extractRules("SR-03 নীল ২টা লাগবে").color).toBe("blue");
    expect(extractRules("KR-02 kalo duita nibo").qty).toBe(2);
  });
  it("districts and zones", () => {
    expect(detectDistrict("Ashulia, Savar")).toMatchObject({ district: "Dhaka", zone: "sub_dhaka" });
    expect(detectDistrict("Kandirpar, Comilla")).toMatchObject({ district: "Cumilla", zone: "outside_dhaka" });
    expect(detectDistrict("উত্তরা")).toMatchObject({ district: "Dhaka", zone: "inside_dhaka" });
  });
});
