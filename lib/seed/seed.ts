// Deterministic demo seed. Shared by local PGlite boot, scripts/seed.ts (Supabase) and demo reset.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Backend, Tx } from "../db/backend";
import { detectDistrict, zoneForDistrict, type Zone } from "../domain/districts";
import { redact } from "../domain/redact";
import { extractRules } from "../domain/rules-extractor";
import { DEMO_PASSWORD, DEMO_SCRIPT, DEMO_USERS, SHOP_AMMU, SHOP_RINA } from "./constants";
import { chunkDoc, KB_DOCS } from "./kb";

type R = Record<string, unknown>;
const uuid = () => crypto.randomUUID();

function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T,>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)],
    chance: (p: number) => next() < p,
  };
}

export async function insert(tx: Tx, table: string, rows: R[]) {
  if (!rows.length) return;
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  for (let i = 0; i < rows.length; i += 200) {
    const batch = rows.slice(i, i + 200);
    const params: unknown[] = [];
    const values = batch
      .map((r) => "(" + cols.map((c) => {
        if (!(c in r)) return "default";
        const v = r[c] ?? null;
        params.push(v !== null && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date) ? JSON.stringify(v) : v);
        return "$" + params.length;
      }).join(",") + ")")
      .join(",");
    await tx.query(`insert into ${table} (${cols.join(",")}) values ${values}`, params);
  }
}

export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  return `scrypt$${salt}$${crypto.scryptSync(pw, salt, 32).toString("hex")}`;
}

const now = () => Date.now();
const ago = (days: number, hours = 0) => new Date(now() - days * 86400000 - hours * 3600000);

// ---------------- catalog ----------------
type V = [color: string | null, size: string | null, stock: number];
const CATALOG: Record<"rina" | "ammu", Array<[code: string, bn: string, en: string, cat: string, price: number, variants: V[]]>> = {
  rina: [
    ["SR-12", "জামদানি কটন শাড়ি", "Jamdani-style cotton saree", "saree", 1850, [["red", null, 6], ["blue", null, 4], ["green", null, 2]]],
    ["SR-07", "টাঙ্গাইল তাঁত শাড়ি", "Tangail tant saree", "saree", 1450, [["white", null, 8], ["red", null, 5]]],
    ["SR-15", "মসলিন সিল্ক শাড়ি", "Muslin silk saree", "saree", 3200, [["maroon", null, 3], ["golden", null, 2]]],
    ["SR-21", "কাতান শাড়ি", "Katan saree", "saree", 5600, [["red", null, 2], ["purple", null, 1]]],
    ["SR-03", "বাটিক কটন শাড়ি", "Batik cotton saree", "saree", 1250, [["blue", null, 9], ["yellow", null, 7]]],
    ["SR-18", "হাফ সিল্ক শাড়ি", "Half silk saree", "saree", 2400, [["pink", null, 5], ["green", null, 4]]],
    ["SR-25", "রাজশাহী সিল্ক শাড়ি", "Rajshahi silk saree", "saree", 4800, [["cream", null, 3], ["maroon", null, 2]]],
    ["SR-30", "বেনারসি শাড়ি", "Benarasi saree", "saree", 12500, [["red", null, 2]]],
    ["TP-04", "লন থ্রি-পিস", "Lawn three-piece", "three-piece", 1650, [["pink", "M", 4], ["pink", "L", 3], ["pink", "XL", 1]]],
    ["TP-09", "কটন থ্রি-পিস", "Cotton three-piece", "three-piece", 1350, [["blue", "M", 5], ["blue", "L", 4]]],
    ["TP-11", "এমব্রয়ডারি থ্রি-পিস", "Embroidered three-piece", "three-piece", 2850, [["maroon", "M", 3], ["maroon", "L", 2]]],
    ["KR-02", "কটন কুর্তি", "Cotton kurti", "kurti", 950, [["white", "S", 4], ["white", "M", 6], ["white", "L", 3]]],
    ["KR-06", "প্রিন্ট কুর্তি", "Printed kurti", "kurti", 850, [["green", "M", 5], ["green", "L", 2]]],
    ["OR-01", "জর্জেট ওড়না", "Georgette orna", "orna", 450, [["black", null, 10], ["pink", null, 8]]],
    ["BL-05", "ব্লাউজ পিস", "Blouse piece", "blouse", 350, [["red", null, 12], ["black", null, 1]]],
  ],
  ammu: [
    ["PT-01", "পাটিসাপটা পিঠা (১২ পিস)", "Patishapta pitha (12 pcs)", "pitha", 360, [[null, null, 15]]],
    ["PT-02", "ভাপা পিঠা (১০ পিস)", "Bhapa pitha (10 pcs)", "pitha", 300, [[null, null, 20]]],
    ["PT-03", "নকশি পিঠা (২০ পিস)", "Nakshi pitha (20 pcs)", "pitha", 600, [[null, null, 6]]],
    ["PT-04", "চিতই পিঠা (১০ পিস)", "Chitoi pitha (10 pcs)", "pitha", 250, [[null, null, 18]]],
    ["AC-01", "আমের আচার", "Mango pickle", "pickle", 350, [[null, "500G", 14], [null, "1KG", 6]]],
    ["AC-02", "জলপাইয়ের আচার", "Olive (jolpai) pickle", "pickle", 320, [[null, "500G", 10]]],
    ["AC-03", "চালতার আচার", "Chalta pickle", "pickle", 300, [[null, "500G", 2]]],
    ["AC-04", "রসুনের আচার", "Garlic pickle", "pickle", 380, [[null, "500G", 9]]],
    ["AC-05", "মিক্সড আচার", "Mixed pickle", "pickle", 420, [[null, "500G", 7]]],
    ["GH-01", "খাঁটি গাওয়া ঘি", "Pure cow ghee", "ghee", 900, [[null, "500G", 5]]],
  ],
};

const NAMES = ["Fatema Akter", "Nusrat Jahan", "Sadia Islam", "Taslima Begum", "Rokeya Khatun", "Shirin Akter", "Farzana Rahman",
  "Jannatul Ferdous", "Sharmin Sultana", "Laboni Akter", "Shathi Roy", "Ruma Begum", "Popy Chowdhury", "Mim Hossain", "Sonia Khan",
  "Moushumi Sarker", "Rehana Parvin", "Lipi Rani", "Nasrin Akter", "Hasina Mamun", "Shampa Paul", "Afroza Bari", "Dilruba Yasmin",
  "Rupa Saha", "Anika Tabassum", "Tahmina Hoque", "Rumana Afrin", "Sabina Yeasmin", "Bristy Akter", "Nadia Karim", "Israt Jahan",
  "Orpa Biswas", "Lamia Haque", "Keya Pal", "Rafiq Uddin", "Kamal Hossain", "Arif Chowdhury", "Sohel Rana", "Imran Kabir",
  "Tanvir Ahmed", "Masud Rana", "Rasel Mia", "Jahid Hasan", "Shakil Ahmed", "Nayeem Islam", "Faisal Mahmud", "Mehedi Hasan",
  "Sajib Saha", "Rubel Mia", "Habib Rahman", "Zahid Alam", "Shamim Reza", "Biplob Das", "Mithun Roy", "Parvez Alam",
  "Ayesha Siddika", "Salma Khatun", "Morium Begum", "Tasnim Ara", "Umme Habiba"];

const ADDRESSES_RINA = ["House 4, Road 2, Mirpur 11, Dhaka", "Flat 3B, Sector 7, Uttara, Dhaka", "House 18, Road 9/A, Dhanmondi, Dhaka",
  "Block C, Bashundhara R/A, Dhaka", "Shyamoli Ring Road, Dhaka", "Jamgora, Ashulia, Savar", "Tongi Station Road, Gazipur",
  "Chashara, Narayanganj", "Kandirpar, Cumilla", "Zindabazar, Sylhet", "Shaheb Bazar, Rajshahi", "Sonadanga, Khulna",
  "Satmatha, Bogura", "Sadar Road, Barishal", "Ganginarpar, Mymensingh", "Jahaj Company Mor, Rangpur", "Agrabad, Chattogram",
  "Mohammadpur, Dhaka", "Khilgaon, Dhaka", "Feni Sadar, Feni"];
const ADDRESSES_AMMU = ["GEC Circle, Chattogram", "Nasirabad, Chattogram", "Halishahar, Chattogram", "Agrabad, Chattogram",
  "Chawkbazar, Chattogram", "Khulshi, Chattogram", "Panchlaish, Chattogram", "Mirpur 2, Dhaka", "Kandirpar, Cumilla", "Feni Sadar, Feni"];

const COURIER_FOR_ZONE: Record<Zone, string[]> = {
  inside_dhaka: ["steadfast", "pathao", "steadfast"],
  sub_dhaka: ["steadfast", "redx"],
  outside_dhaka: ["redx", "steadfast", "pathao"],
};

function phoneFor(r: ReturnType<typeof rng>): string {
  return "+8801" + r.pick(["3", "4", "5", "6", "7", "8", "9"]) + String(r.int(10000000, 99999999));
}

function trx(r: ReturnType<typeof rng>): string {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  while (!(/[A-Z]/.test(s) && /\d/.test(s))) s = Array.from({ length: 10 }, () => A[r.int(0, A.length - 1)]).join("");
  return s;
}

// ---------------- tenants ----------------
export async function seedTenants(tx: Tx, opts: { localAuth: boolean }) {
  const users = Object.values(DEMO_USERS);
  if (opts.localAuth) {
    await insert(tx, "auth.users", users.map((u) => ({ id: u.id, email: u.email, encrypted_password: hashPassword(DEMO_PASSWORD) })));
  }
  await insert(tx, "profiles", users.map((u) => ({ id: u.id, full_name: u.name, phone: u.phone, is_platform_admin: u.id === DEMO_USERS.admin.id })));
  await insert(tx, "shops", [
    { id: SHOP_RINA, name: "Rina's Saree Ghor", slug: "rinas-saree-ghor", district: "Dhaka", is_demo: true,
      brand_voice: { tone: "warm and respectful, like an elder sister", address_customer_as: "apu", greeting_bn: "আসসালামু আলাইকুম আপু", signoff: "— Rina, Rina's Saree Ghor", languages: ["bn", "banglish"], avoid: ["emoji spam", "pushy discounts"] } },
    { id: SHOP_AMMU, name: "Ammu's Kitchen", slug: "ammus-kitchen", district: "Chattogram", is_demo: true,
      brand_voice: { tone: "homely and cheerful", address_customer_as: "bhai/apu", greeting_bn: "আসসালামু আলাইকুম", signoff: "— Ammu's Kitchen", languages: ["bn", "en"], avoid: ["health claims"] } },
  ]);
  await insert(tx, "shop_settings", [
    { shop_id: SHOP_RINA, bkash_number: "+8801711000321", nagad_number: "+8801711000321" },
    { shop_id: SHOP_AMMU, bkash_number: "+8801511000555", nagad_number: null },
  ]);
  await insert(tx, "shop_members", [
    { shop_id: SHOP_RINA, user_id: DEMO_USERS.rina.id, role: "owner" },
    { shop_id: SHOP_RINA, user_id: DEMO_USERS.staff.id, role: "staff" },
    { shop_id: SHOP_RINA, user_id: DEMO_USERS.reseller.id, role: "reseller" },
    { shop_id: SHOP_RINA, user_id: DEMO_USERS.reseller2.id, role: "reseller" },
    { shop_id: SHOP_AMMU, user_id: DEMO_USERS.ammu.id, role: "owner" },
    { shop_id: SHOP_AMMU, user_id: DEMO_USERS.reseller3.id, role: "reseller" },
  ]);
}

// ---------------- knowledge base ----------------
function loadEmbeddings(): Record<string, number[]> {
  const f = path.join(process.cwd(), "supabase", "seed", "embeddings.json");
  try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return {}; }
}
export const chunkKey = (s: string) => crypto.createHash("sha1").update(s).digest("hex");

export async function seedKb(tx: Tx, which: "global" | "rina" | "ammu") {
  const emb = loadEmbeddings();
  const shopId = which === "global" ? null : which === "rina" ? SHOP_RINA : SHOP_AMMU;
  for (const d of KB_DOCS.filter((x) => x.shop === which)) {
    const docId = uuid();
    await insert(tx, "kb_documents", [{ id: docId, shop_id: shopId, slug: d.slug, title: d.title, body: d.body }]);
    await insert(tx, "kb_chunks", chunkDoc(d.body).map((c) => {
      const e = emb[chunkKey(c)];
      return { id: uuid(), shop_id: shopId, document_id: docId, content: c, embedding: e ? `[${e.join(",")}]` : null };
    }));
  }
}

// ---------------- operational data for one demo shop ----------------
export async function seedShopData(tx: Tx, which: "rina" | "ammu") {
  const shopId = which === "rina" ? SHOP_RINA : SHOP_AMMU;
  const r = rng(which === "rina" ? 1207 : 3003);
  const fees: Record<Zone, number> = { inside_dhaka: 70, sub_dhaka: 100, outside_dhaka: 130 };

  // products & variants
  const products: R[] = [];
  const variants: Array<R & { id: string; price: number; stock_qty: number; product_code: string; color: string | null; size: string | null }> = [];
  for (const [code, bn, en, cat, price, vs] of CATALOG[which]) {
    const pid = uuid();
    products.push({ id: pid, shop_id: shopId, code, title_bn: bn, title_en: en, category: cat, price, status: "active",
      image_url: `/products/${code.toLowerCase()}.svg` });
    for (const [color, size, stock] of vs) {
      variants.push({ id: uuid(), shop_id: shopId, product_id: pid, color, size, price, stock_qty: stock, reserved_qty: 0, low_stock_at: 2, product_code: code });
    }
  }

  // customers
  const nCust = which === "rina" ? 40 : 20;
  const addrs = which === "rina" ? ADDRESSES_RINA : ADDRESSES_AMMU;
  const names = which === "rina" ? NAMES.slice(0, 40) : NAMES.slice(40, 60);
  const customers = Array.from({ length: nCust }, (_, i) => {
    const address = addrs[i % addrs.length];
    const loc = detectDistrict(address);
    return { id: uuid(), shop_id: shopId, name: names[i], phone_e164: phoneFor(r), address, district: loc?.district ?? "Dhaka",
      tags: [] as string[], orders_count: 0, returns_count: 0, unreachable_count: 0, consent_marketing: r.chance(0.6),
      created_at: ago(r.int(30, 120)), zone: (loc?.zone ?? "inside_dhaka") as Zone };
  });
  // a couple of customers with a rough history, for the risk view
  customers[5].unreachable_count = 2;
  customers[9].tags = ["wholesale"];
  customers[3].tags = ["regular"];

  // scripted mismatch customer (Section 6, case 2)
  let mismatchCustomer: (typeof customers)[number] | null = null;
  if (which === "rina") {
    mismatchCustomer = { id: uuid(), shop_id: shopId, name: DEMO_SCRIPT.mismatch.customerName, phone_e164: DEMO_SCRIPT.mismatch.senderPhone,
      address: "Kandirpar, Cumilla", district: "Cumilla", tags: [], orders_count: 0, returns_count: 0, unreachable_count: 0,
      consent_marketing: false, created_at: ago(2), zone: "outside_dhaka" };
    customers.push(mismatchCustomer);
  }

  // orders
  const plan: Array<[string, number]> = which === "rina"
    ? [["delivered", 18], ["shipped", 5], ["packed", 3], ["confirmed", 5], ["awaiting_payment", 5], ["draft", 2], ["returned", 4], ["cancelled", 3]]
    : [["delivered", 7], ["shipped", 1], ["packed", 1], ["confirmed", 1], ["awaiting_payment", 2], ["draft", 1], ["returned", 1], ["cancelled", 1]];
  const statuses = plan.flatMap(([s, n]) => Array(n).fill(s) as string[]);

  const orders: R[] = [], items: R[] = [], events: R[] = [], payments: R[] = [], wallet: R[] = [], shipments: R[] = [], ledger: R[] = [];
  const resellers = which === "rina" ? [DEMO_USERS.reseller.id, DEMO_USERS.reseller2.id] : [DEMO_USERS.reseller3.id];
  const ev = (o: R, kind: string, label: string, actor: string, at: Date, meta: R = {}) =>
    events.push({ id: uuid(), shop_id: shopId, order_id: o.id, kind, label, actor_type: actor, meta, created_at: at });
  const used = new Map<string, number>(); // reserved per variant

  let seq = which === "rina" ? 1 : 501;
  const yymm = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", year: "2-digit", month: "2-digit" }).formatToParts(new Date());
  const ym = (yymm.find((p) => p.type === "year")?.value ?? "26") + (yymm.find((p) => p.type === "month")?.value ?? "11");

  statuses.forEach((status, i) => {
    const c = customers[(i * 7 + 3) % nCust];
    const age = status === "delivered" || status === "returned" ? r.int(4, 29) : status === "cancelled" ? r.int(2, 20)
      : status === "shipped" ? r.int(1, 3) : status === "packed" || status === "confirmed" ? r.int(0, 2) : r.int(0, 1);
    const created = ago(age, r.int(1, 10));
    const nItems = r.chance(0.25) ? 2 : 1;
    const its: Array<{ v: (typeof variants)[number]; qty: number }> = [];
    for (let k = 0; k < nItems; k++) {
      const v = r.pick(variants.filter((x) => x.price < 10000));
      if (!its.find((x) => x.v.id === v.id)) its.push({ v, qty: r.chance(0.15) ? 2 : 1 });
    }
    const subtotal = its.reduce((s, x) => s + x.v.price * x.qty, 0);
    const zone = c.zone;
    const fee = fees[zone];
    const mode = zone === "outside_dhaka" ? (r.chance(0.5) ? "cod_advance" : "prepaid") : r.chance(0.5) ? "cod" : "prepaid";
    const total = subtotal + fee;
    const advance = mode === "prepaid" ? total : mode === "cod_advance" ? fee : 0;
    const source = i % 9 === 4 ? "reseller" : i % 6 === 0 ? "live" : i % 3 === 0 ? "manual" : "chat";
    const o: R = { id: uuid(), shop_id: shopId, order_no: `JH-${ym}-${String(seq++).padStart(4, "0")}`, customer_id: c.id, source, status,
      payment_mode: mode, subtotal, delivery_fee: fee, discount: 0, total, advance_due: advance, ship_name: c.name, ship_phone: c.phone_e164,
      ship_address: c.address, ship_district: c.district, ship_zone: zone, reseller_id: source === "reseller" ? r.pick(resellers) : null,
      cancel_reason: status === "cancelled" ? r.pick(["Customer changed mind", "Unpaid for 48 hours", "Out of stock colour"]) : null,
      stock_released: status === "cancelled", created_at: created, confirmed_at: null };
    orders.push(o);
    for (const it of its) items.push({ id: uuid(), shop_id: shopId, order_id: o.id, variant_id: it.v.id, qty: it.qty, unit_price: it.v.price, created_at: created });

    ev(o, "created", source === "chat" ? "Draft order created from chat" : source === "live" ? "Order created from live claim" : "Order created", source === "chat" ? "agent" : "user", created);
    if (["draft", "awaiting_payment", "confirmed", "packed"].includes(status)) {
      for (const it of its) used.set(it.v.id, (used.get(it.v.id) ?? 0) + it.qty);
      ev(o, "stock_reserved", "Stock reserved", "system", new Date(+created + 1000));
    }
    if (status === "draft") return;
    if (advance > 0) ev(o, "link_sent", "Order link sent to customer", "agent", new Date(+created + 60000));
    if (status === "awaiting_payment") return;
    if (status === "cancelled" && r.chance(0.5)) { ev(o, "cancelled", `Cancelled: ${o.cancel_reason}`, "system", new Date(+created + 2 * 86400000)); return; }

    const paidAt = new Date(+created + r.int(10, 300) * 60000);
    if (advance > 0) {
      const t = trx(r);
      const method = r.chance(0.75) ? "bkash" : "nagad";
      wallet.push({ id: uuid(), shop_id: shopId, method, trx_id: t, amount: advance, sender_phone: c.phone_e164, received_at: paidAt, matched_order_id: o.id });
      payments.push({ id: uuid(), shop_id: shopId, order_id: o.id, method, amount: advance, trx_id: t, status: "verified", verified_by: "rule", created_at: paidAt });
      ev(o, "payment_verified", `${method === "bkash" ? "bKash" : "Nagad"} payment matched (exact)`, "system", paidAt, { trx_id: t });
    }
    o.confirmed_at = paidAt;
    ev(o, "confirmed", "Order confirmed", "system", new Date(+paidAt + 1000));
    if (status === "cancelled") { ev(o, "cancelled", `Cancelled: ${o.cancel_reason}`, "user", new Date(+paidAt + 86400000)); return; }
    if (status === "confirmed") return;
    ev(o, "packed", "Packed", "user", new Date(+paidAt + 3 * 3600000));
    if (status === "packed") return;

    const courier = r.pick(COURIER_FOR_ZONE[zone]);
    const bookedAt = new Date(+paidAt + 5 * 3600000);
    const tn = `${courier === "steadfast" ? "SF" : courier === "pathao" ? "PT" : "RX"}${r.int(1000000, 9999999)}`;
    const sev = [{ status: "booked", at: bookedAt.toISOString(), note: "Booked" }, { status: "picked", at: new Date(+bookedAt + 6 * 3600000).toISOString(), note: "Picked up from shop" }];
    let sstatus = "in_transit";
    sev.push({ status: "in_transit", at: new Date(+bookedAt + 20 * 3600000).toISOString(), note: "At sorting hub" });
    if (status === "delivered") { sstatus = "delivered"; sev.push({ status: "delivered", at: new Date(+bookedAt + 40 * 3600000).toISOString(), note: "Delivered to customer" }); }
    if (status === "returned") { sstatus = "returned"; sev.push({ status: "returned", at: new Date(+bookedAt + 70 * 3600000).toISOString(), note: "Customer unreachable — returned" }); }
    shipments.push({ id: uuid(), shop_id: shopId, order_id: o.id, courier, tracking_no: tn, zone, fee, cod_amount: total - advance, status: sstatus, events: sev, booked_at: bookedAt, created_at: bookedAt });
    ev(o, "shipped", `Booked with ${courier[0].toUpperCase() + courier.slice(1)} · ${tn}`, "user", bookedAt);
    if (status === "delivered") ev(o, "delivered", "Delivered", "system", new Date(+bookedAt + 40 * 3600000));
    if (status === "returned") { ev(o, "returned", "Returned by courier · restocked", "system", new Date(+bookedAt + 70 * 3600000)); c.returns_count++; }
    if (o.reseller_id && status === "delivered") {
      ledger.push({ id: uuid(), shop_id: shopId, reseller_id: o.reseller_id, order_id: o.id, amount: Math.round(subtotal * 0.1), type: "earned", created_at: new Date(+bookedAt + 41 * 3600000) });
    }
  });

  // scripted mismatch order + reused TrxID case
  const approvals: R[] = [];
  if (which === "rina" && mismatchCustomer) {
    const v = variants.find((x) => x.product_code === "TP-04" && x.size === "M")!;
    const o: R = { id: uuid(), shop_id: shopId, order_no: `JH-${ym}-${String(seq++).padStart(4, "0")}`, customer_id: mismatchCustomer.id, source: "chat",
      status: "awaiting_payment", payment_mode: "prepaid", subtotal: 1650, delivery_fee: 130, discount: 0, total: 1780, advance_due: 1780,
      ship_name: mismatchCustomer.name, ship_phone: mismatchCustomer.phone_e164, ship_address: mismatchCustomer.address, ship_district: "Cumilla",
      ship_zone: "outside_dhaka", created_at: ago(0, 20), stock_released: false, reseller_id: null, cancel_reason: null, confirmed_at: null };
    orders.push(o);
    items.push({ id: uuid(), shop_id: shopId, order_id: o.id, variant_id: v.id, qty: 1, unit_price: 1650, created_at: o.created_at });
    used.set(v.id, (used.get(v.id) ?? 0) + 1);
    ev(o, "created", "Draft order created from chat", "agent", o.created_at as Date);
    ev(o, "link_sent", "Order link sent to customer", "agent", new Date(+(o.created_at as Date) + 60000));
    wallet.push({ id: uuid(), shop_id: shopId, method: "bkash", trx_id: DEMO_SCRIPT.mismatch.trxId, amount: DEMO_SCRIPT.mismatch.paid,
      sender_phone: DEMO_SCRIPT.mismatch.senderPhone, received_at: ago(0, 18), matched_order_id: null });

    // reused TrxID: customer re-submits a TrxID already matched to an earlier order
    const paidOrder = orders.find((x) => x.status === "delivered" && x.advance_due as number > 0)!;
    const reusedTrx = (payments.find((p) => p.order_id === paidOrder.id)!).trx_id as string;
    const dupOrder = orders.find((x) => x.status === "awaiting_payment" && x.id !== o.id)!;
    payments.push({ id: uuid(), shop_id: shopId, order_id: dupOrder.id, method: "bkash", amount: dupOrder.advance_due, trx_id: reusedTrx, status: "duplicate", verified_by: null, note: `TrxID already used for ${paidOrder.order_no}`, created_at: ago(0, 6) });
    ev(dupOrder, "payment_duplicate", "TrxID already used on another order — sent for approval", "system", ago(0, 6), { trx_id: reusedTrx });
    approvals.push({ id: uuid(), shop_id: shopId, action: "payment_duplicate", status: "pending",
      reason: `TrxID ${reusedTrx} was already matched to ${paidOrder.order_no}.`, payload: { order_id: dupOrder.id, order_no: dupOrder.order_no, trx_id: reusedTrx }, created_at: ago(0, 6) });

    // high-value order waiting for approval
    const ben = variants.find((x) => x.product_code === "SR-30")!;
    const hc = customers[12];
    const hv: R = { id: uuid(), shop_id: shopId, order_no: `JH-${ym}-${String(seq++).padStart(4, "0")}`, customer_id: hc.id, source: "chat", status: "draft",
      payment_mode: "prepaid", subtotal: 12500, delivery_fee: fees[hc.zone], discount: 0, total: 12500 + fees[hc.zone], advance_due: 12500 + fees[hc.zone],
      ship_name: hc.name, ship_phone: hc.phone_e164, ship_address: hc.address, ship_district: hc.district, ship_zone: hc.zone, created_at: ago(0, 3),
      stock_released: false, reseller_id: null, cancel_reason: null, confirmed_at: null };
    orders.push(hv);
    items.push({ id: uuid(), shop_id: shopId, order_id: hv.id, variant_id: ben.id, qty: 1, unit_price: 12500, created_at: hv.created_at });
    used.set(ben.id, (used.get(ben.id) ?? 0) + 1);
    ev(hv, "created", "Draft order created from chat", "agent", hv.created_at as Date);
    ev(hv, "approval_requested", "Order above ৳10,000 — waiting for seller approval", "system", hv.created_at as Date);
    approvals.push({ id: uuid(), shop_id: shopId, action: "high_value_order", status: "pending", reason: "Order total is above ৳10,000.",
      payload: { order_id: hv.id, order_no: hv.order_no, total: hv.total }, created_at: ago(0, 3) });

    // reseller payout request + one paid payout (guarantee at least one delivered reseller sale)
    if (!ledger.some((l) => l.reseller_id === DEMO_USERS.reseller.id)) {
      for (const d of orders.filter((x) => x.status === "delivered").slice(0, 2)) {
        d.source = "reseller";
        d.reseller_id = DEMO_USERS.reseller.id;
        ledger.push({ id: uuid(), shop_id: shopId, reseller_id: d.reseller_id, order_id: d.id, amount: Math.round((d.subtotal as number) * 0.1), type: "earned", created_at: ago(2) });
      }
    }
    const earned =ledger.filter((l) => l.reseller_id === DEMO_USERS.reseller.id).reduce((s, l) => s + (l.amount as number), 0);
    if (earned > 0) {
      const paid = Math.round(earned / 2);
      ledger.push({ id: uuid(), shop_id: shopId, reseller_id: DEMO_USERS.reseller.id, order_id: null, amount: paid, type: "paid", created_at: ago(7) });
      approvals.push({ id: uuid(), shop_id: shopId, action: "payout", status: "pending", reason: `${DEMO_USERS.reseller.name} requested a payout.`,
        payload: { reseller_id: DEMO_USERS.reseller.id, amount: earned - paid }, created_at: ago(1) });
    }
  }

  // stock: reserved never exceeds stock
  for (const v of variants) {
    const u = used.get(v.id) ?? 0;
    v.reserved_qty = u;
    if (v.stock_qty < u) v.stock_qty = u + (v.product_code === "SR-12" ? 3 : 0);
  }
  // SR-12 red must have stock for the demo
  const sr12red = variants.find((v) => v.product_code === "SR-12" && v.color === "red");
  if (sr12red) sr12red.stock_qty = Math.max(sr12red.stock_qty, (sr12red.reserved_qty as number) + 5);

  for (const o of orders) {
    const c = customers.find((x) => x.id === o.customer_id);
    if (c && o.status === "delivered") c.orders_count++;
  }

  await insert(tx, "products", products);
  await insert(tx, "variants", variants.map(({ product_code: _p, ...v }) => v));
  await insert(tx, "customers", customers.map(({ zone: _z, ...c }) => c));
  await insert(tx, "consents", customers.flatMap((c) => [
    { shop_id: shopId, customer_id: c.id, purpose: "order_updates", granted: true },
    { shop_id: shopId, customer_id: c.id, purpose: "marketing", granted: c.consent_marketing },
  ]));

  // conversations & messages
  const convs: R[] = [], msgs: R[] = [];
  const SCRIPTS: Record<"rina" | "ammu", Array<[string, string, Array<[string, string]>]>> = {
    rina: [
      ["messenger", "banglish", [["in", "apu SR-07 sada ta ache?"], ["out", "জি আপু, SR-07 সাদা স্টকে আছে। দাম ৳১,৪৫০।"], ["in", "ok 1ta nibo, Uttara delivery"]]],
      ["facebook_comment", "banglish", [["in", "PP"], ["out", "আপু ইনবক্স চেক করুন, দাম পাঠিয়েছি।"]]],
      ["whatsapp", "bn", [["in", "আপু SR-18 গোলাপি টা কত?"], ["out", "আপু, SR-18 হাফ সিল্ক গোলাপি ৳২,৪০০।"], ["in", "ঢাকার বাইরে ডেলিভারি চার্জ কত?"]]],
      ["messenger", "en", [["in", "Hi, is the katan saree available in red?"], ["out", "Yes apu, SR-21 red has 2 pieces left. Price ৳5,600."]]],
      ["messenger", "banglish", [["in", "dam koto apu?"]]],
      ["facebook_comment", "banglish", [["in", "inbox e price den"]]],
      ["whatsapp", "banglish", [["in", "2ta lagbe, Cumilla delivery charge koto?"]]],
      ["messenger", "banglish", [["in", "bkash korsi apu"], ["out", "ধন্যবাদ আপু! অর্ডার লিংকে TrxID টা দিয়ে দিন প্লিজ।"]]],
      ["messenger", "banglish", [["in", "apu parcel kobe pabo?"]]],
      ["whatsapp", "banglish", [["in", "cancel korte chai"]]],
      ["messenger", "bn", [["in", "ঠিকানা: বাসা ৭, রোড ৩, উত্তরা"]]],
      ["messenger", "banglish", [["in", "TP-04 pink M size ache?"], ["out", "জি আপু আছে, ৳১,৬৫০।"], ["in", "thik ache 1ta din"]]],
      ["facebook_comment", "banglish", [["in", "SR-03 blue koto?"]]],
      ["whatsapp", "en", [["in", "Do you deliver to Sylhet? How many days?"], ["out", "Yes apu, 2–4 days outside Dhaka. Delivery ৳130."]]],
      ["messenger", "banglish", [["in", "KR-02 white M 2ta nibo. Shathi, 017XXXXXXXX pore dibo"]]],
      ["messenger", "bn", [["in", "শাড়ির সাথে ব্লাউজ পিস আছে?"]]],
      ["facebook_comment", "banglish", [["in", "SR-12 lal ta ki ache? dam?"]]],
      ["whatsapp", "banglish", [["in", "apu exchange kora jabe? color ta mile nai"]]],
      ["messenger", "en", [["in", "Thank you apu, saree ta khub shundor!"], ["out", "ধন্যবাদ আপু! আবার আসবেন।"]]],
      ["messenger", "banglish", [["in", "OR-01 kalo 1ta + BL-05 lal 1ta, Mirpur 11"]]],
    ],
    ammu: [
      ["messenger", "bn", [["in", "আমের আচার ১ কেজি কত?"], ["out", "১ কেজি আমের আচার ৳৬৫০।"]]],
      ["whatsapp", "banglish", [["in", "PT-01 2ta lagbe kal, Nasirabad"]]],
      ["facebook_comment", "banglish", [["in", "PP"]]],
      ["messenger", "en", [["in", "Do you ship pickles to Dhaka?"], ["out", "Yes, pickles ship nationwide. Delivery ৳130."]]],
      ["messenger", "banglish", [["in", "AC-02 1ta nibo, Halishahar, bkash korbo"]]],
      ["whatsapp", "bn", [["in", "পিঠা কবে পাবো?"]]],
      ["messenger", "banglish", [["in", "ghee ta khati to?"]]],
      ["messenger", "bn", [["in", "নকশি পিঠা ২০ পিস অর্ডার দিতে চাই"]]],
      ["facebook_comment", "banglish", [["in", "dam koto?"]]],
      ["whatsapp", "banglish", [["in", "cancel korte chai, plan change"]]],
    ],
  };
  const runs: R[] = [];
  const aliases = ["groq#1", "groq#2", "groq#3", "gemini#1", "gemini#2", "gemini#3", "openrouter#1", "openrouter#2", "openrouter#3"];
  SCRIPTS[which].forEach(([channel, lang, lines], i) => {
    const c = customers[(i * 3 + 1) % nCust];
    const last = i % 2 === 0 ? ago(0, r.int(1, 20)) : ago(r.int(2, 6), r.int(0, 10));
    const id = uuid();
    convs.push({ id, shop_id: shopId, channel, customer_id: c.id, handle: c.name, last_customer_msg_at: last, created_at: new Date(+last - lines.length * 600000),
      summary: lines.length > 1 ? `Customer asked about ${lines[0][1].slice(0, 40)}…` : null });
    lines.forEach(([dir, body], k) => {
      const at = new Date(+last - (lines.length - 1 - k) * 300000);
      const intent = dir === "in" ? extractRules(body).intent : null;
      msgs.push({ id: uuid(), shop_id: shopId, conversation_id: id, direction: dir, body, lang: dir === "in" ? lang : null, intent, created_at: at, ai_draft: false });
      if (intent === "order" && i % 3 !== 2) {
        const o = orders.find((x) => x.source === "chat" && !x.conversation_id);
        if (o) { o.conversation_id = id; convs[convs.length - 1].customer_id = o.customer_id; convs[convs.length - 1].handle = o.ship_name; }
      }
      if (dir === "in") {
        const red = redact(body);
        const fb = i % 7 === 3 ? "provider" : i % 11 === 5 ? "rules" : "none";
        const alias = fb === "rules" ? null : aliases[(i + k) % 3 + (fb === "provider" ? 3 : 0)];
        runs.push({ id: uuid(), shop_id: shopId, agent: "message", task: "extraction", input_redacted: red.text,
          output: { lang, seeded: true }, provider: alias?.split("#")[0] ?? "rules", model: alias ? "(seeded)" : null, key_alias: alias,
          latency_ms: fb === "rules" ? 3 : r.int(280, 1900), fallback: fb, attempts: fb === "provider" ? [{ key: aliases[i % 3], error: "429" }] : [],
          checks: [{ name: "phone_valid", ok: true }], decision: "auto", is_seed: true, created_at: at });
      }
    });
  });

  // live session (Rina only)
  const live: R[] = [], comments: R[] = [], claims: R[] = [];
  if (which === "rina") {
    const sid = uuid();
    const start = ago(3, 4);
    live.push({ id: sid, shop_id: shopId, title: "Friday saree live — new jamdani", status: "ended", started_at: start, ended_at: new Date(+start + 3600000), created_at: start });
    const lines = ["SR-12 blue 1ta", "PP", "SR-07 red", "dam koto?", "SR-03 yellow 1ta nibo", "beautiful apu", "SR-18 pink", "Cumilla delivery hobe?", "SR-12 green", "OR-01 black 2ta", "live e discount ache?", "SR-03 blue"];
    lines.forEach((body, k) => {
      const cid = uuid();
      const cust = customers[(k * 5 + 2) % nCust];
      const at = new Date(+start + k * 240000);
      comments.push({ id: cid, shop_id: shopId, session_id: sid, handle: cust.name, body, created_at: at });
      const code = body.match(/([A-Z]{2}-\d{2})\s*(\w+)?/);
      if (code) {
        const v = variants.find((x) => x.product_code === code[1] && (!code[2] || x.color === code[2] || ({ red: "red", blue: "blue" } as R)[code[2]] === x.color)) ?? variants.find((x) => x.product_code === code[1]);
        if (v) claims.push({ id: uuid(), shop_id: shopId, session_id: sid, comment_id: cid, customer_id: cust.id, variant_id: v.id, qty: /2ta/.test(body) ? 2 : 1,
          status: k % 3 === 2 ? "expired" : "confirmed", expires_at: new Date(+at + 15 * 60000), created_at: at,
          order_id: k % 3 === 2 ? null : (orders.find((o) => o.source === "live" && o.customer_id === cust.id)?.id ?? null) });
      }
    });
  }

  // other agent runs: replies, payment vision, content, insights
  const others: Array<[string, string, string]> = [["reply", "reply", "Customer asked about delivery to [district]"], ["payment_vision", "vision", "[screenshot]"],
    ["content", "caption", "Post for SR-12 in bn"], ["insights", "insights", "Daily numbers"], ["reply", "reply", "Customer asked price of [code]"]];
  while (runs.length < (which === "rina" ? 35 : 15)) {
    const [agent, task, input] = others[runs.length % others.length];
    const alias = task === "vision" ? `gemini#${r.int(1, 3)}` : r.pick(aliases);
    runs.push({ id: uuid(), shop_id: shopId, agent, task, input_redacted: input, output: { seeded: true }, provider: alias.split("#")[0], model: "(seeded)",
      key_alias: alias, latency_ms: r.int(400, 3200), fallback: r.chance(0.12) ? "provider" : "none", attempts: [], checks: [], decision: agent === "reply" ? "auto" : "none",
      is_seed: true, created_at: ago(r.int(0, 20), r.int(0, 23)) });
  }

  const memory: R[] = [
    { id: uuid(), shop_id: shopId, subject: "seller", subject_id: shopId, key: "policy.outside_dhaka", value: which === "rina" ? "Delivery fee in advance outside Dhaka" : "Pitha only inside Chattogram city", source: "shop policy doc", expires_at: null },
    { id: uuid(), shop_id: shopId, subject: "customer", subject_id: customers[0].id, key: "preferred_payment", value: "bkash", source: "3 past orders", expires_at: ago(-180) },
    { id: uuid(), shop_id: shopId, subject: "customer", subject_id: customers[0].id, key: "language", value: "banglish", source: "conversation", expires_at: ago(-90) },
    { id: uuid(), shop_id: shopId, subject: "customer", subject_id: customers[3].id, key: "size", value: "M", source: "order history", expires_at: ago(-180) },
  ];

  const posts: R[] = which === "rina"
    ? [{ id: uuid(), shop_id: shopId, product_id: products[1].id, lang: "bn", caption: "টাঙ্গাইলের তাঁতে বোনা নরম কটন শাড়ি — সাদা আর লাল। দাম ৳১,৪৫০। অর্ডার করতে কমেন্টে SR-07 লিখুন বা ইনবক্স করুন।", hashtags: ["#TangailSaree", "#তাঁতশাড়ি", "#RinasSareeGhor"], status: "published", ai_draft: false, created_at: ago(5) }]
    : [{ id: uuid(), shop_id: shopId, product_id: products[4].id, lang: "bn", caption: "আম্মুর হাতের আমের আচার — ৫০০ গ্রাম ৳৩৫০, ১ কেজি ৳৬৫০। সারা দেশে ডেলিভারি।", hashtags: ["#AmmusKitchen", "#আচার"], status: "published", ai_draft: false, created_at: ago(4) }];

  // audit trail derived from events
  const audits: R[] = events.slice(0, which === "rina" ? 35 : 15).map((e) => ({ shop_id: shopId, actor_type: e.actor_type === "customer" ? "system" : e.actor_type,
    actor_id: e.actor_type === "user" ? (which === "rina" ? DEMO_USERS.rina.id : DEMO_USERS.ammu.id) : e.actor_type === "agent" ? "message-agent" : "system",
    action: `order.${e.kind}`, entity: "order", entity_id: e.order_id, diff: { label: e.label }, created_at: e.created_at }));

  await insert(tx, "conversations", convs);
  await insert(tx, "messages", msgs);
  await insert(tx, "orders", orders);
  await insert(tx, "order_items", items);
  await insert(tx, "order_events", events);
  await insert(tx, "wallet_transactions", wallet);
  await insert(tx, "payments", payments);
  await insert(tx, "shipments", shipments);
  if (which === "rina") {
    const shared: R[] = products.slice(0, 8).map((p) => ({ shop_id: shopId, reseller_id: DEMO_USERS.reseller.id as string, product_id: p.id, reseller_price: Math.round((p.price as number) * 1.1 / 10) * 10 }));
    shared.push(...products.slice(8, 12).map((p) => ({ shop_id: shopId, reseller_id: DEMO_USERS.reseller2.id, product_id: p.id, reseller_price: Math.round((p.price as number) * 1.1 / 10) * 10 })));
    await insert(tx, "reseller_products", shared);
  } else {
    await insert(tx, "reseller_products", products.slice(4, 9).map((p) => ({ shop_id: shopId, reseller_id: DEMO_USERS.reseller3.id, product_id: p.id, reseller_price: Math.round((p.price as number) * 1.15 / 10) * 10 })));
  }
  await insert(tx, "commission_ledger", ledger);
  await insert(tx, "live_sessions", live);
  await insert(tx, "live_comments", comments);
  await insert(tx, "live_claims", claims);
  await insert(tx, "agent_runs", runs);
  await insert(tx, "approvals", approvals);
  await insert(tx, "agent_memory", memory);
  await insert(tx, "posts", posts);
  await insert(tx, "audit_logs", audits);
  await seedKb(tx, which);
  // keep the order number sequence ahead of seeded numbers
  await tx.query("select setval('public.order_no_seq', greatest((select last_value from public.order_no_seq), $1))", [seq + 1000]);
}

export async function seedAll(be: Backend, opts: { localAuth?: boolean } = {}) {
  await be.transaction(async (tx) => {
    await seedTenants(tx, { localAuth: opts.localAuth ?? be.kind === "pglite" });
    await seedKb(tx, "global");
    await seedShopData(tx, "rina");
    await seedShopData(tx, "ammu");
  }, null);
}

export { zoneForDistrict };
