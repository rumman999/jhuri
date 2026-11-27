import "server-only";
import type { Tx } from "@/lib/db";
import { dhakaDateKey } from "@/lib/domain/text";

export async function todayCounts(tx: Tx, shopId: string) {
  const [r] = await tx.query<{ to_confirm: number; to_check: number; to_ship: number; low_stock: number; approvals: number }>(
    `select
      (select count(*)::int from orders where shop_id=$1 and status='draft') to_confirm,
      (select count(*)::int from payments p join orders o on o.id=p.order_id where p.shop_id=$1 and p.status in ('pending','mismatch','duplicate') and o.status in ('awaiting_payment','draft')) to_check,
      (select count(*)::int from orders where shop_id=$1 and status in ('confirmed','packed')) to_ship,
      (select count(*)::int from variants where shop_id=$1 and stock_qty - reserved_qty <= low_stock_at) low_stock,
      (select count(*)::int from approvals where shop_id=$1 and status='pending') approvals`,
    [shopId],
  );
  return r;
}

export async function salesSeries(tx: Tx, shopId: string, days: number, now: Date) {
  const rows = await tx.query<{ d: string; total: number; n: number }>(
    `select to_char(created_at at time zone 'Asia/Dhaka', 'YYYY-MM-DD') d, sum(total)::bigint total, count(*)::int n
     from orders where shop_id=$1 and status not in ('cancelled','draft') and created_at > $2::timestamptz - make_interval(days => $3)
     group by 1`,
    [shopId, now, days],
  );
  const map = new Map(rows.map((r) => [r.d, r]));
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(now.getTime() - (days - 1 - i) * 86400000);
    const key = dhakaDateKey(d);
    return { date: key, total: Number(map.get(key)?.total ?? 0), orders: map.get(key)?.n ?? 0 };
  });
}

/** Dashboard metrics from formulas (Section 12). */
export async function metrics(tx: Tx, shopId: string) {
  const [r] = await tx.query<{ intent_convs: number; captured: number; auto_orders: number; auto_payments: number }>(
    `select
      (select count(distinct m.conversation_id)::int from messages m where m.shop_id=$1 and m.intent='order') intent_convs,
      (select count(distinct m.conversation_id)::int from messages m where m.shop_id=$1 and m.intent='order'
         and exists (select 1 from orders o where o.conversation_id=m.conversation_id)) captured,
      (select count(*)::int from orders where shop_id=$1 and source='chat') auto_orders,
      (select count(*)::int from payments where shop_id=$1 and status='verified' and verified_by='rule') auto_payments`,
    [shopId],
  );
  return {
    captureRate: r.intent_convs ? Math.round((r.captured / r.intent_convs) * 100) : 0,
    captured: r.captured,
    intentConvs: r.intent_convs,
    minutesSaved: r.auto_orders * 3 + r.auto_payments * 2,
    autoOrders: r.auto_orders,
    autoPayments: r.auto_payments,
  };
}

export async function lowStock(tx: Tx, shopId: string) {
  return tx.query<{ id: string; code: string; color: string | null; size: string | null; available: number }>(
    `select v.id, p.code, v.color, v.size, (v.stock_qty - v.reserved_qty) available from variants v join products p on p.id=v.product_id
     where v.shop_id=$1 and v.stock_qty - v.reserved_qty <= v.low_stock_at order by available, p.code limit 8`,
    [shopId],
  );
}

export interface OrderRow {
  id: string;
  order_no: string;
  status: string;
  total: number;
  advance_due: number;
  payment_mode: string;
  source: string;
  ship_name: string | null;
  ship_district: string | null;
  ship_zone: string | null;
  created_at: Date;
  items: string;
  public_token: string;
}

export async function listOrders(tx: Tx, shopId: string, opts: { status?: string; q?: string; limit?: number } = {}) {
  return tx.query<OrderRow>(
    `select o.id, o.order_no, o.status, o.total, o.advance_due, o.payment_mode, o.source, o.ship_name, o.ship_district, o.ship_zone, o.created_at, o.public_token,
            coalesce((select string_agg(p.code || coalesce(' ' || v.color, '') || coalesce(' ' || v.size, '') || ' ×' || i.qty, ', ')
                      from order_items i join variants v on v.id=i.variant_id join products p on p.id=v.product_id where i.order_id=o.id), '') items
     from orders o where o.shop_id=$1 and ($2::text is null or o.status=$2)
       and ($3::text is null or o.order_no ilike '%'||$3||'%' or o.ship_name ilike '%'||$3||'%')
     order by o.created_at desc limit $4`,
    [shopId, opts.status ?? null, opts.q ?? null, opts.limit ?? 200],
  );
}

export async function variantOptions(tx: Tx, shopId: string) {
  const rows = await tx.query<{ id: string; code: string; title_en: string; color: string | null; size: string | null; price: number; available: number }>(
    `select v.id, p.code, p.title_en, v.color, v.size, v.price, (v.stock_qty - v.reserved_qty) available
     from variants v join products p on p.id=v.product_id where v.shop_id=$1 and p.status='active' order by p.code, v.color, v.size`,
    [shopId],
  );
  return rows.map((r) => ({ id: r.id, code: r.code, price: r.price, available: r.available, label: [r.code, r.color, r.size].filter(Boolean).join(" · ") }));
}

export async function listConversations(tx: Tx, shopId: string) {
  return tx.query<{ id: string; channel: string; handle: string; last_customer_msg_at: Date | null; last_body: string | null; last_dir: string | null; intent: string | null; has_order: boolean }>(
    `select c.id, c.channel, c.handle, c.last_customer_msg_at,
            (select body from messages m where m.conversation_id=c.id order by created_at desc limit 1) last_body,
            (select direction from messages m where m.conversation_id=c.id order by created_at desc limit 1) last_dir,
            (select intent from messages m where m.conversation_id=c.id and direction='in' and intent is not null order by created_at desc limit 1) intent,
            exists (select 1 from orders o where o.conversation_id=c.id) has_order
     from conversations c where c.shop_id=$1 order by c.last_customer_msg_at desc nulls last limit 100`,
    [shopId],
  );
}
