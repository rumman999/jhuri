import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { deleteMemoryAction } from "@/app/app/more-actions";
import { ActionButton } from "@/components/jhuri/action-button";
import { PageHeader, Pill, StatusBadge } from "@/components/jhuri/brand";
import { requireSeller, withShop } from "@/lib/context";
import { riskScore } from "@/lib/domain/decisions";
import { formatDhaka, formatTaka } from "@/lib/domain/text";
import { shopReturnRate } from "@/lib/services/orders";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requireSeller(["owner", "staff"]);
  const t = await getTranslations("status");
  const d = await withShop(ctx, async (tx) => {
    const [c] = await tx.query<{ name: string; phone_e164: string | null; address: string | null; district: string | null; orders_count: number; returns_count: number; unreachable_count: number; anonymised_at: Date | null }>(
      "select name, phone_e164, address, district, orders_count, returns_count, unreachable_count, anonymised_at from customers where id=$1 and shop_id=$2", [id, ctx.shop.id]);
    if (!c) return null;
    return {
      c, rate: await shopReturnRate(tx, ctx.shop.id),
      orders: await tx.query<{ id: string; order_no: string; status: string; total: number; created_at: Date }>("select id, order_no, status, total, created_at from orders where customer_id=$1 order by created_at desc", [id]),
      consents: await tx.query<{ purpose: string; granted: boolean; updated_at: Date }>("select purpose, granted, updated_at from consents where customer_id=$1", [id]),
      memory: await tx.query<{ id: string; key: string; value: string; source: string; expires_at: Date | null }>("select id, key, value, source, expires_at from agent_memory where subject='customer' and subject_id=$1 order by key", [id]),
    };
  });
  if (!d) notFound();
  const r = riskScore({ shopReturnRate: d.rate, customerReturns: d.c.returns_count, unreachableCount: d.c.unreachable_count, address: d.c.address, isFirstOrder: d.c.orders_count === 0, paymentMode: "cod", orderTotal: 2000 });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <PageHeader title={d.c.name} sub={`${d.c.phone_e164?.replace(/^\+88/, "") ?? "—"} · ${d.c.address ?? ""}`} />
        <section className="receipt p-4">
          <h2 className="mb-2 flex items-center justify-between font-semibold">Risk for a ৳2,000 COD order <Pill tone={r.level === "high" ? "red" : r.level === "medium" ? "amber" : "emerald"}>{r.level} · {r.score}</Pill></h2>
          <ul className="space-y-1 text-sm">{r.reasons.map((x) => <li key={x.factor} className="flex justify-between"><span>{x.detail}</span><span className="num">+{x.points}</span></li>)}</ul>
          <p className="mt-2 text-xs text-muted-foreground">Transparent formula: shop return rate, past returns, unreachable phone, address completeness, first-order COD value. Names and districts are never inputs. It advises; it never blocks.</p>
        </section>
        <section className="receipt p-4">
          <h2 className="mb-2 font-semibold">Consent</h2>
          <ul className="text-sm">{d.consents.map((c) => <li key={c.purpose} className="flex justify-between py-1"><span>{c.purpose.replace("_", " ")}</span><span>{c.granted ? "granted" : "not granted"} · {formatDhaka(c.updated_at)}</span></li>)}</ul>
        </section>
      </div>
      <div className="space-y-4">
        <section className="receipt p-4">
          <h2 className="mb-2 font-semibold">What Jhuri remembers</h2>
          {d.memory.length === 0 ? <p className="text-sm text-muted-foreground">Nothing stored.</p> : (
            <ul className="divide-y divide-dashed divide-input text-sm">
              {d.memory.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-2 py-2">
                  <span><strong>{m.key}</strong>: {m.value}<br /><span className="text-xs text-muted-foreground">source: {m.source}{m.expires_at ? ` · expires ${formatDhaka(m.expires_at, { year: "numeric", hour: undefined, minute: undefined })}` : ""}</span></span>
                  <ActionButton action={deleteMemoryAction.bind(null, m.id)} label="Delete" size="sm" variant="outline" done="Deleted" />
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="receipt p-4">
          <h2 className="mb-2 font-semibold">Orders</h2>
          <ul className="space-y-1 text-sm">{d.orders.map((o) => <li key={o.id} className="flex items-center justify-between gap-2"><Link href={`/app/orders/${o.id}`} className="order-no underline">{o.order_no}</Link><span className="num">{formatTaka(o.total)}</span><StatusBadge status={o.status} label={t(o.status)} /></li>)}</ul>
        </section>
      </div>
    </div>
  );
}
