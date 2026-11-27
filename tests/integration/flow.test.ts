import { beforeAll, describe, expect, it } from "vitest";
import { extractOrderFields } from "@/lib/agents/message";
import { readPaymentScreenshot } from "@/lib/agents/writers";
import { asService, asUser } from "@/lib/db";
import { DEMO_SCRIPT, DEMO_USERS, SHOP_AMMU, SHOP_RINA } from "@/lib/seed/constants";
import { receiveFromCustomer, simulateWalletReceipt } from "@/lib/services/channels";
import { runtime } from "@/lib/services/core";
import { createOrder } from "@/lib/services/orders";
import { submitPayment } from "@/lib/services/payments";
import { bookShipment } from "@/lib/services/shipping";
import { runTimers } from "@/lib/services/timers";

const RINA = DEMO_USERS.rina.id;
const BASE = "http://test.local";

beforeAll(async () => {
  await asService((tx) => tx.query("select 1")); // boots + seeds in-memory PGlite
});

describe("Section 6 demo script with all LLM providers disabled", () => {
  let conv = "";
  let orderId = "";

  it("1–2: customer message → rule extraction with every field checked", async () => {
    conv = await asService(async (tx) => {
      const [c] = await tx.query<{ id: string }>("insert into conversations (shop_id, channel, handle, is_demo_script) values ($1,'whatsapp','Rahima',true) returning id", [SHOP_RINA]);
      await receiveFromCustomer(tx, SHOP_RINA, c.id, DEMO_SCRIPT.message, (await runtime(tx, SHOP_RINA)).now);
      return c.id;
    });
    const ex = await extractOrderFields(SHOP_RINA, DEMO_SCRIPT.message);
    expect(ex.source).toBe("rules");
    expect(ex.fields).toMatchObject({ product_code: "SR-12", color: "red", qty: 1, name: "Rahima", phone: "+8801712345678", district: "Dhaka", zone: "inside_dhaka" });
    expect(ex.checks.every((c) => c.ok)).toBe(true);
    expect(ex.confidence).toBe(100);
    expect(ex.variant?.color).toBe("red");

    // 3: seller taps Create order → stock reserved, link auto-sent inside the 24h window
    const before = await asService((tx) => tx.query<{ reserved_qty: number }>("select reserved_qty from variants where id=$1", [ex.variant!.variant_id]));
    const r = await asUser(RINA, (tx) => createOrder(tx, {
      shopId: SHOP_RINA, actor: { type: "user", id: RINA }, source: "chat", conversationId: conv,
      customer: { name: "Rahima", phone: ex.fields.phone!, address: ex.fields.address! }, items: [{ variantId: ex.variant!.variant_id, qty: 1 }],
      paymentMode: "prepaid", baseUrl: BASE, idempotencyKey: "test-demo-1",
    }));
    orderId = r.orderId;
    expect(r.status).toBe("awaiting_payment");
    expect(r.total).toBe(1920);
    expect(r.linkStatus).toBe("sent");
    const after = await asService((tx) => tx.query<{ reserved_qty: number }>("select reserved_qty from variants where id=$1", [ex.variant!.variant_id]));
    expect(after[0].reserved_qty).toBe(before[0].reserved_qty + 1);
    const out = await asService((tx) => tx.query<{ body: string }>("select body from messages where conversation_id=$1 and direction='out'", [conv]));
    expect(out.some((m) => m.body.includes(`/o/${r.token}`))).toBe(true);

    // idempotent retry returns the same order
    const again = await asUser(RINA, (tx) => createOrder(tx, {
      shopId: SHOP_RINA, actor: { type: "user", id: RINA }, source: "chat", conversationId: conv,
      customer: { name: "Rahima", phone: ex.fields.phone!, address: ex.fields.address! }, items: [{ variantId: ex.variant!.variant_id, qty: 1 }],
      paymentMode: "prepaid", baseUrl: BASE, idempotencyKey: "test-demo-1",
    }));
    expect(again.orderId).toBe(orderId);
  });

  it("4: screenshot vision unavailable → customer types TrxID → exact match verifies", async () => {
    const v = await readPaymentScreenshot(SHOP_RINA, { mime: "image/png", data: "AAAA" });
    expect(v.ok).toBe(false); // falls back to asking for the TrxID
    await asService(async (tx) => simulateWalletReceipt(tx, SHOP_RINA, { method: "bkash", trxId: DEMO_SCRIPT.trxId, amount: 1920, sender: DEMO_SCRIPT.senderPhone, at: new Date() }));
    const r = await asService((tx) => submitPayment(tx, { orderId, trxId: DEMO_SCRIPT.trxId, via: "text" }));
    expect(r.status).toBe("verified");
    expect(r.orderStatus).toBe("confirmed");
    const ev = await asService((tx) => tx.query<{ kind: string }>("select kind from order_events where order_id=$1", [orderId]));
    expect(ev.map((e) => e.kind)).toContain("courier_suggested");
  });

  it("5: booking gives a tracking number to both sides", async () => {
    const b = await asUser(RINA, (tx) => bookShipment(tx, SHOP_RINA, orderId, { type: "user", id: RINA }));
    expect(b.trackingNo).toMatch(/^(SF|PT|RX)\d{7}$/);
    const out = await asService((tx) => tx.query<{ body: string }>("select body from messages where conversation_id=$1 and direction='out' order by created_at desc limit 1", [conv]));
    expect(out[0].body).toContain(b.trackingNo);
  });

  it("6: fast-forward → delivered, thank-you sent because consent exists", async () => {
    await asService((tx) => tx.query("update shop_settings set clock_offset_seconds = clock_offset_seconds + 172800 where shop_id=$1", [SHOP_RINA]));
    const r = await asUser(RINA, (tx) => runTimers(tx, SHOP_RINA, BASE));
    expect(r.delivered).toBeGreaterThanOrEqual(1);
    const [o] = await asService((tx) => tx.query<{ status: string }>("select status from orders where id=$1", [orderId]));
    expect(o.status).toBe("delivered");
    const ev = await asService((tx) => tx.query<{ kind: string; label: string }>("select kind, label from order_events where order_id=$1 and kind like 'thank_you%'", [orderId]));
    expect(ev[0].kind).toBe("thank_you");
  });

  it("thank-you is skipped when the customer has not consented", async () => {
    const { id } = await asService(async (tx) => {
      const [v] = await tx.query<{ id: string }>("select v.id from variants v join products p on p.id=v.product_id where p.shop_id=$1 and p.code='OR-01' and v.color='black'", [SHOP_RINA]);
      const [c] = await tx.query<{ id: string }>("insert into conversations (shop_id, channel, handle, last_customer_msg_at) values ($1,'whatsapp','No consent', now() + interval '3 days') returning id", [SHOP_RINA]);
      const r = await createOrder(tx, { shopId: SHOP_RINA, actor: { type: "system", id: "t" }, source: "chat", conversationId: c.id, customer: { name: "Nadia", phone: "01755512345", address: "House 1, Road 1, Uttara, Dhaka" }, items: [{ variantId: v.id, qty: 1 }], paymentMode: "cod", baseUrl: BASE });
      await tx.query("update consents set granted=false where customer_id=(select customer_id from orders where id=$1) and purpose='order_updates'", [r.orderId]);
      return { id: r.orderId };
    });
    await asUser(RINA, (tx) => bookShipment(tx, SHOP_RINA, id, { type: "user", id: RINA }));
    await asService((tx) => tx.query("update shop_settings set clock_offset_seconds = clock_offset_seconds + 172800 where shop_id=$1", [SHOP_RINA]));
    await asUser(RINA, (tx) => runTimers(tx, SHOP_RINA, BASE));
    const ev = await asService((tx) => tx.query<{ kind: string }>("select kind from order_events where order_id=$1 and kind like 'thank_you%'", [id]));
    expect(ev[0].kind).toBe("thank_you_skipped");
  });
});

describe("payment approvals", () => {
  async function newPrepaidOrder(code: string, size: string | null, phone: string, address: string) {
    return asService(async (tx) => {
      const [v] = await tx.query<{ id: string }>("select v.id from variants v join products p on p.id=v.product_id where p.shop_id=$1 and p.code=$2 and ($3::text is null or v.size=$3)", [SHOP_RINA, code, size]);
      await tx.query("update variants set stock_qty = reserved_qty + 3 where id=$1", [v.id]);
      return createOrder(tx, { shopId: SHOP_RINA, actor: { type: "system", id: "t" }, source: "manual", customer: { name: "Sumaiya", phone, address }, items: [{ variantId: v.id, qty: 1 }], paymentMode: "prepaid", baseUrl: BASE });
    });
  }
  it("mismatched amount goes to Approvals and the order stays unpaid", async () => {
    const o = await newPrepaidOrder("TP-04", "M", DEMO_SCRIPT.mismatch.senderPhone, "House 9, Road 2, Kandirpar, Cumilla");
    expect(o.total).toBe(1780);
    const r = await asService((tx) => submitPayment(tx, { orderId: o.orderId, trxId: DEMO_SCRIPT.mismatch.trxId, via: "text" }));
    expect(r.status).toBe("mismatch");
    expect(r.orderStatus).toBe("awaiting_payment");
    const a = await asService((tx) => tx.query<{ action: string }>("select action from approvals where payload->>'order_id'=$1", [o.orderId]));
    expect(a[0].action).toBe("payment_mismatch");
  });
  it("reused TrxID is flagged as duplicate", async () => {
    const o = await newPrepaidOrder("SR-07", null, "01811122233", "House 3, Road 4, Dhanmondi, Dhaka");
    const r = await asService((tx) => submitPayment(tx, { orderId: o.orderId, trxId: DEMO_SCRIPT.trxId, via: "text" }));
    expect(r.status).toBe("duplicate");
  });
});

describe("stock race", () => {
  it("two simultaneous claims on the last item: exactly one succeeds", async () => {
    const vid = await asService(async (tx) => {
      const [v] = await tx.query<{ id: string }>("select v.id from variants v join products p on p.id=v.product_id where p.shop_id=$1 and p.code='SR-21' and v.color='purple'", [SHOP_RINA]);
      await tx.query("update variants set stock_qty = reserved_qty + 1 where id=$1", [v.id]);
      return v.id;
    });
    const attempt = (n: number) => asUser(RINA, (tx) => createOrder(tx, {
      shopId: SHOP_RINA, actor: { type: "user", id: RINA }, source: "live", customer: { name: `Racer ${n}`, phone: `0171000000${n}`, address: "House 1, Road 1, Mirpur, Dhaka" },
      items: [{ variantId: vid, qty: 1 }], paymentMode: "cod", baseUrl: BASE,
    }));
    const results = await Promise.allSettled([attempt(1), attempt(2)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    const [v] = await asService((tx) => tx.query<{ stock_qty: number; reserved_qty: number }>("select stock_qty, reserved_qty from variants where id=$1", [vid]));
    expect(v.reserved_qty).toBe(v.stock_qty);
  });
});

describe("tenancy & governance", () => {
  it("cross-shop RLS: each owner sees only their shop", async () => {
    const rina = await asUser(RINA, (tx) => tx.query<{ shop_id: string }>("select distinct shop_id from orders"));
    const ammu = await asUser(DEMO_USERS.ammu.id, (tx) => tx.query<{ shop_id: string }>("select distinct shop_id from orders"));
    expect(rina.map((r) => r.shop_id)).toEqual([SHOP_RINA]);
    expect(ammu.map((r) => r.shop_id)).toEqual([SHOP_AMMU]);
    await expect(asUser(RINA, (tx) => tx.query("insert into products (shop_id, code, title_bn, title_en, price) values ($1,'X-1','x','x',1)", [SHOP_AMMU]))).rejects.toThrow();
    const leaked = await asUser(RINA, (tx) => tx.query("update orders set discount=1 where shop_id=$1 returning id", [SHOP_AMMU]));
    expect(leaked).toHaveLength(0);
  });
  it("staff cannot read settings or payouts; reseller sees only shared products", async () => {
    expect(await asUser(DEMO_USERS.staff.id, (tx) => tx.query("select * from shop_settings"))).toHaveLength(0);
    expect(await asUser(DEMO_USERS.staff.id, (tx) => tx.query("select * from commission_ledger"))).toHaveLength(0);
    const shared = await asUser(DEMO_USERS.reseller.id, (tx) => tx.query("select id from products"));
    const all = await asService((tx) => tx.query("select product_id from reseller_products where reseller_id=$1", [DEMO_USERS.reseller.id]));
    expect(shared.length).toBe(all.length);
  });
  it("audit rows cannot be updated or deleted (even by the service role)", async () => {
    await expect(asService((tx) => tx.query("update audit_logs set action='tampered'"))).rejects.toThrow(/append-only/);
    await expect(asService((tx) => tx.query("delete from audit_logs"))).rejects.toThrow(/append-only/);
    await expect(asUser(RINA, (tx) => tx.query("update audit_logs set action='tampered'"))).rejects.toThrow();
  });
  it("demo reset refuses non-admins and real tenants", async () => {
    await expect(asUser(RINA, (tx) => tx.query("select reset_demo_shop($1)", [SHOP_RINA]))).rejects.toThrow(/platform admin/);
    const real = await asService(async (tx) => (await tx.query<{ id: string }>("insert into shops (name, slug, district) values ('Real','real-shop','Dhaka') returning id"))[0].id);
    await expect(asService((tx) => tx.query("select reset_demo_shop($1)", [real]))).rejects.toThrow(/not a demo shop/);
  });
  it("no raw phone or TrxID is stored in agent_runs", async () => {
    const rows = await asService((tx) => tx.query<{ t: string }>("select input_redacted || ' ' || coalesce(output::text,'') t from agent_runs"));
    expect(rows.length).toBeGreaterThan(50);
    for (const r of rows) {
      expect(r.t).not.toMatch(/(?:\+?88)?01[3-9]\d{8}/);
      expect(r.t).not.toMatch(/CK72HZ9QW4|DM48PQ2XT7/);
    }
  });
});
