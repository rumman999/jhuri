import { handle, rateLimit } from "@/lib/api";
import { asService } from "@/lib/db";

/** Anonymised sample of demo orders: no names, phones or addresses; dates truncated to day. */
export const GET = handle(async () => {
  await rateLimit("data-sample", 20, 300);
  const rows = await asService((tx) => tx.query<Record<string, string | number>>(
    `select substr(md5(o.id::text), 1, 10) order_ref, s.name shop, o.status, o.source, o.payment_mode, o.ship_district district, o.ship_zone zone,
            o.subtotal, o.delivery_fee, o.total, to_char(o.created_at at time zone 'Asia/Dhaka', 'YYYY-MM-DD') order_day,
            (select string_agg(p.code, '|') from order_items i join variants v on v.id=i.variant_id join products p on p.id=v.product_id where i.order_id=o.id) items
     from orders o join shops s on s.id=o.shop_id where s.is_demo order by o.created_at`));
  const cols = Object.keys(rows[0] ?? { order_ref: "" });
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=jhuri-anonymised-sample.csv" } });
});
