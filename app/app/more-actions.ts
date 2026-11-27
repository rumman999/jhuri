"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { baseUrl, requireSeller, withShop } from "@/lib/context";
import { asService } from "@/lib/db";
import { extractRules } from "@/lib/domain/rules-extractor";
import { audit, orderEvent, runtime, UserError } from "@/lib/services/core";
import { createOrder } from "@/lib/services/orders";

type R<T> = { ok: true; data: T } | { ok: false; error: string };
async function act<T>(fn: () => Promise<T>): Promise<R<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (e instanceof UserError || e instanceof z.ZodError) return { ok: false, error: e instanceof z.ZodError ? e.issues[0]?.message ?? "Invalid input" : e.message };
    if ((e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw e;
    console.error("[action]", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
const Uuid = z.string().uuid();

// ---------------- products & stock ----------------
export async function updateStockAction(variantId: string, stockQty: number) {
  return act(async () => {
    const ctx = await requireSeller(["owner", "staff"]);
    const id = Uuid.parse(variantId);
    const q = z.number().int().min(0).max(100000).parse(stockQty);
    await withShop(ctx, async (tx) => {
      const [v] = await tx.query<{ stock_qty: number; reserved_qty: number }>("select stock_qty, reserved_qty from variants where id=$1 and shop_id=$2", [id, ctx.shop.id]);
      if (!v) throw new UserError("Variant not found");
      if (q < v.reserved_qty) throw new UserError(`${v.reserved_qty} units are held for open orders; stock cannot go below that`);
      await tx.query("update variants set stock_qty=$2 where id=$1", [id, q]);
      await audit(tx, ctx.shop.id, { type: "user", id: ctx.userId }, "stock.updated", "variant", id, { from: v.stock_qty, to: q });
    });
    revalidatePath("/app/products");
    return true;
  });
}

const CsvRow = z.object({
  code: z.string().regex(/^[A-Za-z]{2,3}-\d{1,3}$/, "code like SR-12"),
  title_en: z.string().min(1).max(120),
  title_bn: z.string().max(120).default(""),
  category: z.string().max(40).default("general"),
  price: z.coerce.number().int().min(0).max(10_000_000),
  color: z.string().max(30).default(""),
  size: z.string().max(20).default(""),
  stock: z.coerce.number().int().min(0).max(100000),
});

/** CSV columns: code,title_en,title_bn,category,price,color,size,stock — one row per variant. */
export async function importCsvAction(csv: string) {
  return act(async () => {
    const ctx = await requireSeller(["owner", "staff"]);
    const text = z.string().max(200_000).parse(csv);
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) throw new UserError("CSV needs a header row and at least one product row");
    const header = lines[0].split(",").map((h) => h.trim().toLowerCase());
    const rows = lines.slice(1).map((l, i) => {
      const cells = l.split(",").map((c) => c.trim());
      const obj = Object.fromEntries(header.map((h, j) => [h, cells[j] ?? ""]));
      const r = CsvRow.safeParse(obj);
      if (!r.success) throw new UserError(`Row ${i + 2}: ${r.error.issues[0].path.join(".")} — ${r.error.issues[0].message}`);
      return r.data;
    });
    let created = 0, variants = 0;
    await withShop(ctx, async (tx) => {
      for (const r of rows) {
        const code = r.code.toUpperCase();
        let [p] = await tx.query<{ id: string }>("select id from products where shop_id=$1 and code=$2", [ctx.shop.id, code]);
        if (!p) {
          [p] = await tx.query<{ id: string }>("insert into products (shop_id, code, title_en, title_bn, category, price) values ($1,$2,$3,$4,$5,$6) returning id",
            [ctx.shop.id, code, r.title_en, r.title_bn || r.title_en, r.category, r.price]);
          created++;
        }
        const [v] = await tx.query<{ id: string }>("select id from variants where product_id=$1 and coalesce(color,'')=$2 and coalesce(size,'')=$3", [p.id, r.color.toLowerCase(), r.size.toUpperCase()]);
        if (v) await tx.query("update variants set stock_qty=greatest($2, reserved_qty), price=$3 where id=$1", [v.id, r.stock, r.price]);
        else await tx.query("insert into variants (shop_id, product_id, color, size, price, stock_qty) values ($1,$2,$3,$4,$5,$6)",
          [ctx.shop.id, p.id, r.color.toLowerCase() || null, r.size.toUpperCase() || null, r.price, r.stock]);
        variants++;
      }
      await audit(tx, ctx.shop.id, { type: "user", id: ctx.userId }, "products.imported", "shop", ctx.shop.id, { rows: rows.length, created });
    });
    revalidatePath("/app/products");
    return { products: created, variants };
  });
}

// ---------------- settings (owner only) ----------------
const Settings = z.object({
  fee_inside_dhaka: z.number().int().min(0).max(2000),
  fee_sub_dhaka: z.number().int().min(0).max(2000),
  fee_outside_dhaka: z.number().int().min(0).max(2000),
  ai_daily_cap: z.number().int().min(0).max(10000),
  tone: z.string().max(200),
  signoff: z.string().max(120),
});
export async function saveSettingsAction(input: z.infer<typeof Settings>) {
  return act(async () => {
    const ctx = await requireSeller(["owner"]);
    const s = Settings.parse(input);
    await withShop(ctx, async (tx) => {
      await tx.query("update shop_settings set fee_inside_dhaka=$2, fee_sub_dhaka=$3, fee_outside_dhaka=$4, ai_daily_cap=$5 where shop_id=$1",
        [ctx.shop.id, s.fee_inside_dhaka, s.fee_sub_dhaka, s.fee_outside_dhaka, s.ai_daily_cap]);
      await tx.query("update shops set brand_voice = brand_voice || $2::jsonb where id=$1", [ctx.shop.id, JSON.stringify({ tone: s.tone, signoff: s.signoff })]);
      await audit(tx, ctx.shop.id, { type: "user", id: ctx.userId }, "settings.updated", "shop", ctx.shop.id, s);
    });
    revalidatePath("/app/settings");
    return true;
  });
}

// ---------------- memory ----------------
export async function deleteMemoryAction(memoryId: string) {
  return act(async () => {
    const ctx = await requireSeller(["owner", "staff"]);
    const id = Uuid.parse(memoryId);
    await withShop(ctx, async (tx) => {
      await tx.query("delete from agent_memory where id=$1 and shop_id=$2", [id, ctx.shop.id]);
      await audit(tx, ctx.shop.id, { type: "user", id: ctx.userId }, "memory.deleted", "agent_memory", id);
    });
    revalidatePath("/app/customers", "layout");
    return true;
  });
}

// ---------------- live selling ----------------
const LIVE_SCRIPT = ["SR-12 red 1ta", "PP", "SR-03 blue 1ta nibo", "dam koto?", "SR-18 pink", "OR-01 black 2ta", "beautiful apu", "SR-07 white", "SR-12 blue"];

export async function startLiveAction(title: string) {
  return act(async () => {
    const ctx = await requireSeller(["owner", "staff"]);
    const t = z.string().trim().min(2).max(80).parse(title);
    const [s] = await withShop(ctx, async (tx) => {
      const rt = await runtime(tx, ctx.shop.id);
      return tx.query<{ id: string }>("insert into live_sessions (shop_id, title, status, started_at) values ($1,$2,'live',$3) returning id", [ctx.shop.id, t, rt.now]);
    });
    revalidatePath("/app/live");
    return s.id;
  });
}

/** Simulated comment stream: each comment with a product code becomes a 15-minute stock hold. */
export async function simulateCommentsAction(sessionId: string) {
  return act(async () => {
    const ctx = await requireSeller(["owner", "staff"]);
    const id = Uuid.parse(sessionId);
    const out = await withShop(ctx, async (tx) => {
      const [s] = await tx.query<{ status: string }>("select status from live_sessions where id=$1 and shop_id=$2", [id, ctx.shop.id]);
      if (s?.status !== "live") throw new UserError("Session is not live");
      const rt = await runtime(tx, ctx.shop.id);
      const customers = await tx.query<{ id: string; name: string }>("select id, name from customers where shop_id=$1 and anonymised_at is null order by random() limit 9", [ctx.shop.id]);
      let held = 0, soldOut = 0;
      for (let i = 0; i < LIVE_SCRIPT.length; i++) {
        const body = LIVE_SCRIPT[i];
        const c = customers[i % customers.length];
        const at = new Date(+rt.now + i * 1000);
        const [cm] = await tx.query<{ id: string }>("insert into live_comments (shop_id, session_id, handle, body, created_at) values ($1,$2,$3,$4,$5) returning id", [ctx.shop.id, id, c?.name ?? "Guest", body, at]);
        const f = extractRules(body);
        if (!f.product_code) continue;
        const [v] = await tx.query<{ id: string }>(
          `select v.id from variants v join products p on p.id=v.product_id where p.shop_id=$1 and p.code=$2 and ($3::text is null or v.color=$3)
           order by (v.stock_qty - v.reserved_qty) desc limit 1`, [ctx.shop.id, f.product_code, f.color]);
        if (!v) continue;
        const qty = f.qty ?? 1;
        const [ok] = await tx.query<{ ok: boolean }>("select reserve_stock($1,$2) ok", [v.id, qty]);
        if (!ok.ok) { soldOut++; continue; }
        await tx.query("insert into live_claims (shop_id, session_id, comment_id, customer_id, variant_id, qty, status, expires_at) values ($1,$2,$3,$4,$5,$6,'held',$7)",
          [ctx.shop.id, id, cm.id, c?.id ?? null, v.id, qty, new Date(+at + 15 * 60000)]);
        held++;
      }
      return { comments: LIVE_SCRIPT.length, held, soldOut };
    });
    revalidatePath("/app/live");
    return out;
  });
}

export async function confirmClaimAction(claimId: string) {
  return act(async () => {
    const ctx = await requireSeller(["owner", "staff"]);
    const id = Uuid.parse(claimId);
    const url = await baseUrl();
    const r = await withShop(ctx, async (tx) => {
      const [c] = await tx.query<{ status: string; variant_id: string; qty: number; customer_id: string | null; expires_at: Date }>(
        "select status, variant_id, qty, customer_id, expires_at from live_claims where id=$1 and shop_id=$2", [id, ctx.shop.id]);
      if (!c || c.status !== "held") throw new UserError("Claim is no longer held");
      const rt = await runtime(tx, ctx.shop.id);
      if (new Date(c.expires_at) < rt.now) throw new UserError("Claim expired");
      const [cust] = c.customer_id ? await tx.query<{ name: string; phone_e164: string; address: string }>("select name, phone_e164, address from customers where id=$1", [c.customer_id]) : [];
      if (!cust?.phone_e164) throw new UserError("Customer has no phone on file — create the order from chat instead");
      // hand the hold over to the order atomically (release, then the order reserves)
      await tx.query("select release_stock($1,$2)", [c.variant_id, c.qty]);
      const o = await createOrder(tx, { shopId: ctx.shop.id, actor: { type: "user", id: ctx.userId }, source: "live", customer: { name: cust.name, phone: cust.phone_e164, address: cust.address ?? "" },
        items: [{ variantId: c.variant_id, qty: c.qty }], paymentMode: "cod", baseUrl: url });
      await tx.query("update live_claims set status='confirmed', order_id=$2 where id=$1", [id, o.orderId]);
      return o;
    });
    revalidatePath("/app/live");
    return r;
  });
}

export async function endLiveAction(sessionId: string) {
  return act(async () => {
    const ctx = await requireSeller(["owner", "staff"]);
    const id = Uuid.parse(sessionId);
    await withShop(ctx, async (tx) => {
      const rt = await runtime(tx, ctx.shop.id);
      const held = await tx.query<{ id: string; variant_id: string; qty: number }>("select id, variant_id, qty from live_claims where session_id=$1 and status='held'", [id]);
      for (const h of held) {
        await tx.query("update live_claims set status='expired' where id=$1", [h.id]);
        await tx.query("select release_stock($1,$2)", [h.variant_id, h.qty]);
      }
      await tx.query("update live_sessions set status='ended', ended_at=$2 where id=$1 and shop_id=$3", [id, rt.now, ctx.shop.id]);
      await audit(tx, ctx.shop.id, { type: "user", id: ctx.userId }, "live.ended", "live_session", id, { released: held.length });
    });
    revalidatePath("/app/live");
    return true;
  });
}

// ---------------- resellers ----------------
const ResellerOrder = z.object({
  productId: Uuid, variantId: Uuid, qty: z.number().int().min(1).max(10),
  name: z.string().trim().min(2).max(80), phone: z.string().trim().min(10).max(20), address: z.string().trim().min(4).max(300),
});

/** Resellers cannot write order tables directly (RLS); the service checks the share and creates the order. */
export async function resellerOrderAction(input: z.infer<typeof ResellerOrder>) {
  return act(async () => {
    const ctx = await requireSeller(["reseller"]);
    const b = ResellerOrder.parse(input);
    const url = await baseUrl();
    const [share] = await withShop(ctx, (tx) => tx.query<{ reseller_price: number }>("select reseller_price from reseller_products where product_id=$1 and reseller_id=$2", [b.productId, ctx.userId]));
    if (!share) throw new UserError("This product is not shared with you");
    const r = await asService(async (tx) => {
      const [v] = await tx.query<{ id: string }>("select id from variants where id=$1 and product_id=$2", [b.variantId, b.productId]);
      if (!v) throw new UserError("Variant not found");
      const o = await createOrder(tx, { shopId: ctx.shop.id, actor: { type: "user", id: ctx.userId }, source: "reseller", resellerId: ctx.userId,
        customer: { name: b.name, phone: b.phone, address: b.address }, items: [{ variantId: v.id, qty: b.qty, unitPrice: share.reseller_price }], paymentMode: "cod", baseUrl: url });
      await orderEvent(tx, ctx.shop.id, o.orderId, "reseller", `Placed by reseller ${ctx.name} at reseller price`, "user", new Date());
      return o;
    });
    revalidatePath("/app", "layout");
    return r;
  });
}

export async function requestPayoutAction() {
  return act(async () => {
    const ctx = await requireSeller(["reseller"]);
    const [bal] = await withShop(ctx, (tx) => tx.query<{ bal: number }>(
      "select coalesce(sum(case when type='earned' then amount else -amount end),0)::bigint bal from commission_ledger where reseller_id=$1 and shop_id=$2", [ctx.userId, ctx.shop.id]));
    if (Number(bal.bal) <= 0) throw new UserError("No balance to pay out");
    await asService(async (tx) => {
      const [pending] = await tx.query("select 1 from approvals where shop_id=$1 and action='payout' and status='pending' and payload->>'reseller_id'=$2", [ctx.shop.id, ctx.userId]);
      if (pending) throw new UserError("A payout request is already waiting");
      await tx.query("insert into approvals (shop_id, action, reason, payload) values ($1,'payout',$2,$3)",
        [ctx.shop.id, `${ctx.name} requested a payout.`, JSON.stringify({ reseller_id: ctx.userId, amount: Number(bal.bal) })]);
    });
    revalidatePath("/app/commission");
    return Number(bal.bal);
  });
}
