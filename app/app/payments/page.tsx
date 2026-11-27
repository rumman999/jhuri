import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { EmptyState, PageHeader, StatusBadge } from "@/components/jhuri/brand";
import { requireSeller, withShop } from "@/lib/context";
import { formatDhaka, formatTaka, maskPhone } from "@/lib/domain/text";

export default async function PaymentsPage() {
  const ctx = await requireSeller(["owner", "staff"]);
  const t = await getTranslations();
  const d = await withShop(ctx, async (tx) => ({
    check: await tx.query<{ order_id: string; order_no: string; status: string; amount: number; trx_id: string; note: string | null; method: string }>(
      `select p.order_id, o.order_no, p.status, p.amount, p.trx_id, p.note, p.method from payments p join orders o on o.id=p.order_id
       where p.shop_id=$1 and p.status in ('pending','mismatch','duplicate') and o.status in ('awaiting_payment','draft') order by p.created_at desc`, [ctx.shop.id]),
    wallet: await tx.query<{ id: string; method: string; trx_id: string; amount: number; sender_phone: string | null; received_at: Date; order_no: string | null; order_id: string | null }>(
      `select w.id, w.method, w.trx_id, w.amount, w.sender_phone, w.received_at, o.order_no, o.id order_id from wallet_transactions w left join orders o on o.id=w.matched_order_id
       where w.shop_id=$1 order by w.received_at desc limit 50`, [ctx.shop.id]),
  }));
  return (
    <div className="space-y-5">
      <PageHeader title={t("payments.title")} sub="bKash and Nagad receipts are matched by TrxID + exact amount. Anything else waits for you in Approvals." />
      <section>
        <h2 className="mb-2 font-semibold">{t("today.toCheck")}</h2>
        {d.check.length === 0 ? <EmptyState text={t("today.allClear")} /> : (
          <ul className="grid gap-2 md:grid-cols-2">
            {d.check.map((p) => (
              <li key={p.order_id + p.trx_id} className="receipt p-3 text-sm">
                <div className="flex items-center justify-between"><Link href={`/app/orders/${p.order_id}`} className="order-no underline">{p.order_no}</Link><StatusBadge status={p.status} label={t(`status.${p.status}`)} /></div>
                <p className="mt-1"><span className="capitalize">{p.method}</span> · <span className="order-no">{p.trx_id}</span> · <span className="num">{formatTaka(p.amount)}</span></p>
                {p.note && <p className="text-muted-foreground">{p.note}</p>}
                {p.status !== "pending" && <Link href="/app/approvals" className="text-brand underline">{t("payments.verifyByHand")}</Link>}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2 className="mb-2 font-semibold">{t("payments.inbox")}</h2>
        <div className="overflow-x-auto rounded-lg border border-border bg-white">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left"><tr><th className="p-2">Method</th><th className="p-2">TrxID</th><th className="p-2 text-right">Amount</th><th className="p-2">From</th><th className="p-2">Received</th><th className="p-2">Order</th></tr></thead>
            <tbody>
              {d.wallet.map((w) => (
                <tr key={w.id} className="border-t border-border">
                  <td className="p-2 capitalize">{w.method}</td><td className="order-no p-2">{w.trx_id}</td><td className="num p-2 text-right">{formatTaka(w.amount)}</td>
                  <td className="num p-2">{maskPhone(w.sender_phone)}</td><td className="p-2">{formatDhaka(w.received_at)}</td>
                  <td className="p-2">{w.order_no ? <Link href={`/app/orders/${w.order_id}`} className="order-no underline">{w.order_no}</Link> : <span className="text-st-amber">{t("payments.unmatched")}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Wallet transactions come from the bKash/Nagad simulator. A live merchant API is a swap-in adapter.</p>
      </section>
    </div>
  );
}
