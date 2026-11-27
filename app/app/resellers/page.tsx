import { PageHeader } from "@/components/jhuri/brand";
import { requireSeller, withShop } from "@/lib/context";
import { formatTaka } from "@/lib/domain/text";

export default async function ResellersPage() {
  const ctx = await requireSeller(["owner"]);
  const d = await withShop(ctx, async (tx) => ({
    resellers: await tx.query<{ id: string; full_name: string; shared: number; orders: number; earned: number; paid: number }>(
      `select p.id, p.full_name,
         (select count(*)::int from reseller_products r where r.reseller_id=p.id and r.shop_id=$1) shared,
         (select count(*)::int from orders o where o.reseller_id=p.id and o.shop_id=$1) orders,
         (select coalesce(sum(amount),0)::bigint from commission_ledger l where l.reseller_id=p.id and l.shop_id=$1 and type='earned') earned,
         (select coalesce(sum(amount),0)::bigint from commission_ledger l where l.reseller_id=p.id and l.shop_id=$1 and type='paid') paid
       from shop_members m join profiles p on p.id=m.user_id where m.shop_id=$1 and m.role='reseller'`, [ctx.shop.id]),
    ledger: await tx.query<{ full_name: string; amount: number; type: string; order_no: string | null; created_at: Date }>(
      "select p.full_name, l.amount, l.type, o.order_no, l.created_at from commission_ledger l join profiles p on p.id=l.reseller_id left join orders o on o.id=l.order_id where l.shop_id=$1 order by l.created_at desc limit 30", [ctx.shop.id]),
  }));
  return (
    <div className="space-y-4">
      <PageHeader title="Resellers" sub="Resellers sell your shared products at their own price and earn 10% commission on delivered orders. Payouts need your approval." />
      <ul className="grid gap-3 md:grid-cols-3">
        {d.resellers.map((r) => (
          <li key={r.id} className="receipt p-4 text-sm">
            <h2 className="font-semibold">{r.full_name}</h2>
            <p>{r.shared} shared products · {r.orders} orders</p>
            <p className="num">Earned {formatTaka(Number(r.earned))} · Paid {formatTaka(Number(r.paid))} · <strong>Due {formatTaka(Number(r.earned) - Number(r.paid))}</strong></p>
          </li>
        ))}
      </ul>
      <section className="receipt p-4">
        <h2 className="mb-2 font-semibold">Commission ledger</h2>
        <ul className="divide-y divide-dashed divide-input text-sm">
          {d.ledger.map((l, i) => <li key={i} className="flex justify-between py-1.5"><span>{l.full_name} · {l.type}{l.order_no ? ` · ${l.order_no}` : ""}</span><span className="num">{l.type === "paid" ? "−" : "+"}{formatTaka(l.amount)}</span></li>)}
        </ul>
      </section>
    </div>
  );
}
