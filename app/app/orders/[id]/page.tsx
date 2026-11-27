import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, Bot, Cog, User } from "lucide-react";
import { Pill, StatusBadge } from "@/components/jhuri/brand";
import { OrderActions } from "@/components/jhuri/order-actions";
import { baseUrl, requireSeller, withShop } from "@/lib/context";
import { formatDhaka, formatTaka, maskPhone } from "@/lib/domain/text";
import { customerRisk } from "@/lib/services/orders";
import { runTimers } from "@/lib/services/timers";

export default async function OrderDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requireSeller();
  const t = await getTranslations();
  const url = await baseUrl();
  const d = await withShop(ctx, async (tx) => {
    if (ctx.role !== "reseller") await runTimers(tx, ctx.shop.id, url);
    const [o] = await tx.query<{
      id: string; order_no: string; status: string; payment_mode: string; subtotal: number; delivery_fee: number; discount: number; total: number; advance_due: number;
      ship_name: string | null; ship_phone: string | null; ship_address: string | null; ship_district: string | null; ship_zone: string | null; public_token: string;
      source: string; customer_id: string | null; conversation_id: string | null; created_at: Date; cancel_reason: string | null;
    }>("select * from orders where id=$1 and shop_id=$2", [id, ctx.shop.id]);
    if (!o) return null;
    const items = await tx.query<{ code: string; title_en: string; color: string | null; size: string | null; qty: number; unit_price: number }>(
      "select p.code, p.title_en, v.color, v.size, i.qty, i.unit_price from order_items i join variants v on v.id=i.variant_id join products p on p.id=v.product_id where i.order_id=$1", [id]);
    const events = await tx.query<{ kind: string; label: string; actor_type: string; created_at: Date; meta: Record<string, unknown> }>(
      "select kind, label, actor_type, created_at, meta from order_events where order_id=$1 order by created_at, id", [id]);
    const payments = await tx.query<{ status: string; method: string; amount: number; trx_id: string | null; screenshot_url: string | null; verified_by: string | null; note: string | null }>(
      "select status, method, amount, trx_id, screenshot_url, verified_by, note from payments where order_id=$1 order by created_at", [id]);
    const [ship] = await tx.query<{ courier: string; tracking_no: string; status: string; fee: number; cod_amount: number }>("select courier, tracking_no, status, fee, cod_amount from shipments where order_id=$1 order by created_at desc limit 1", [id]);
    const [cust] = o.customer_id ? await tx.query<{ returns_count: number; unreachable_count: number; orders_count: number; address: string | null }>("select returns_count, unreachable_count, orders_count, address from customers where id=$1", [o.customer_id]) : [];
    const risk = cust ? await customerRisk(tx, ctx.shop.id, cust, o.payment_mode as never, o.total) : null;
    const sug = [...events].reverse().find((e) => e.kind === "courier_suggested");
    return { o, items, events, payments, ship, risk, suggestion: sug ? { courier: String(sug.meta.courier), reason: sug.label.replace(/^Suggested courier — /, "") } : null };
  });
  if (!d) notFound();
  const { o, items, events, payments, ship, risk, suggestion } = d;
  const team = ctx.role !== "reseller";
  const ActorIcon = { agent: Bot, system: Cog, user: User, customer: User } as const;
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/app/orders" className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-muted" aria-label={t("common.back")}><ArrowLeft className="size-5" /></Link>
          <h1 className="order-no text-xl font-semibold">{o.order_no}</h1>
          <StatusBadge status={o.status} label={t(`status.${o.status}`)} />
          <Pill tone="stone">{t(`orders.mode_${o.payment_mode}`)}</Pill>
        </div>
        <section className="receipt p-4" aria-label={t("orders.items")}>
          <ul className="num space-y-1 text-sm">
            {items.map((i) => (
              <li key={i.code + i.color + i.size} className="flex justify-between gap-2"><span><span className="order-no">{i.code}</span> {i.title_en}{i.color ? ` · ${i.color}` : ""}{i.size ? ` · ${i.size}` : ""} ×{i.qty}</span><span>{formatTaka(i.unit_price * i.qty)}</span></li>
            ))}
          </ul>
          <div className="receipt-divider my-3" />
          <dl className="num grid grid-cols-[1fr_auto] gap-y-1 text-sm">
            <dt className="text-muted-foreground">{t("orders.subtotal")}</dt><dd>{formatTaka(o.subtotal)}</dd>
            <dt className="text-muted-foreground">{t("orders.deliveryFee")} · {o.ship_zone ? t(`shipping.zone_${o.ship_zone}`) : ""}</dt><dd>{formatTaka(o.delivery_fee)}</dd>
            <dt className="font-semibold">{t("common.total")}</dt><dd className="font-semibold">{formatTaka(o.total)}</dd>
            {o.advance_due > 0 && <><dt className="text-muted-foreground">{t("orders.advanceDue")}</dt><dd>{formatTaka(o.advance_due)}</dd></>}
            {o.total - o.advance_due > 0 && <><dt className="text-muted-foreground">{t("orders.codDue")}</dt><dd>{formatTaka(o.total - o.advance_due)}</dd></>}
          </dl>
        </section>
        <section className="receipt p-4" aria-label={t("orders.timeline")}>
          <h2 className="mb-3 font-semibold">{t("orders.timeline")}</h2>
          <ol className="space-y-3 border-l-2 border-dashed border-input pl-4">
            {events.map((e, i) => {
              const Icon = ActorIcon[e.actor_type as keyof typeof ActorIcon] ?? Cog;
              return (
                <li key={i} className="relative">
                  <span className="absolute -left-[27px] top-0.5 flex size-5 items-center justify-center rounded-full border border-border bg-white"><Icon className="size-3 text-muted-foreground" aria-hidden /></span>
                  <p className="text-sm">{e.label}</p>
                  <p className="text-xs text-muted-foreground">{formatDhaka(e.created_at)} · {e.actor_type === "agent" ? "AI agent" : e.actor_type}</p>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
      <aside className="space-y-4">
        <OrderActions orderId={o.id} status={o.status} link={`${await baseUrl()}/o/${o.public_token}`} suggestion={suggestion} canAct={team} />
        <section className="receipt p-4 text-sm">
          <h2 className="mb-2 font-semibold">{t("orders.customer")}</h2>
          <p className="font-medium">{o.ship_name}</p>
          <p className="num">{team ? o.ship_phone?.replace(/^\+88/, "") : maskPhone(o.ship_phone)}</p>
          <p className="text-muted-foreground">{o.ship_address}{o.ship_district ? `, ${o.ship_district}` : ""}</p>
          {o.conversation_id && team && <Link href={`/app/inbox/${o.conversation_id}`} className="mt-1 inline-block underline">Chat</Link>}
          {risk && team && (
            <div className="mt-3 rounded-md bg-muted p-2">
              <p className="flex items-center justify-between"><span>{t("orders.risk")}</span><Pill tone={risk.level === "high" ? "red" : risk.level === "medium" ? "amber" : "emerald"}>{risk.level} · {risk.score}</Pill></p>
              <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">{risk.reasons.filter((r) => r.points > 0).map((r) => <li key={r.factor}>+{r.points} {r.detail}</li>)}</ul>
              <p className="mt-1 text-xs text-muted-foreground">Advice only — never blocks an order.</p>
            </div>
          )}
        </section>
        <section className="receipt p-4 text-sm">
          <h2 className="mb-2 font-semibold">{t("orders.payment")}</h2>
          {payments.length === 0 ? <p className="text-muted-foreground">—</p> : (
            <ul className="space-y-2">
              {payments.map((p, i) => (
                <li key={i} className="space-y-1">
                  <div className="flex items-center justify-between gap-2"><span className="capitalize">{p.method} · <span className="num">{formatTaka(p.amount)}</span></span><StatusBadge status={p.status} label={t(`status.${p.status}`)} /></div>
                  <p className="order-no text-xs text-muted-foreground">{p.trx_id}{p.verified_by ? ` · ${p.verified_by === "rule" ? "auto (rule)" : "by seller"}` : ""}</p>
                  {p.note && p.status !== "verified" && <p className="text-xs">{p.note}</p>}
                  {p.screenshot_url && team && <a href={p.screenshot_url} target="_blank" className="text-xs underline">Screenshot</a>}
                </li>
              ))}
            </ul>
          )}
        </section>
        {ship && (
          <section className="receipt p-4 text-sm">
            <h2 className="mb-2 font-semibold">{t("shipping.tracking")}</h2>
            <p className="capitalize">{ship.courier} · <span className="order-no">{ship.tracking_no}</span></p>
            <p className="mt-1"><StatusBadge status={ship.status} label={t(`status.${ship.status}`)} /></p>
            <p className="num mt-1 text-muted-foreground">Fee {formatTaka(ship.fee)} · COD {formatTaka(ship.cod_amount)}</p>
          </section>
        )}
      </aside>
    </div>
  );
}
