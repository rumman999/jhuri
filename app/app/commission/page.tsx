import { requestPayoutAction } from "@/app/app/more-actions";
import { ActionButton } from "@/components/jhuri/action-button";
import { PageHeader } from "@/components/jhuri/brand";
import { requireSeller, withShop } from "@/lib/context";
import { formatDhaka, formatTaka } from "@/lib/domain/text";

export default async function CommissionPage() {
  const ctx = await requireSeller(["reseller"]);
  const rows = await withShop(ctx, (tx) => tx.query<{ amount: number; type: string; order_no: string | null; created_at: Date }>(
    "select l.amount, l.type, o.order_no, l.created_at from commission_ledger l left join orders o on o.id=l.order_id where l.reseller_id=$1 order by l.created_at desc", [ctx.userId]));
  const bal = rows.reduce((s, r) => s + (r.type === "earned" ? r.amount : -r.amount), 0);
  return (
    <div className="space-y-4">
      <PageHeader title="My commission" sub="10% of the subtotal on delivered orders." actions={<ActionButton action={requestPayoutAction} label="Request payout" done="Sent to the shop owner for approval" />} />
      <div className="receipt p-4"><div className="text-sm text-muted-foreground">Balance</div><div className="num text-3xl font-semibold">{formatTaka(bal)}</div></div>
      <ul className="receipt divide-y divide-dashed divide-input p-4 text-sm">
        {rows.map((r, i) => <li key={i} className="flex justify-between py-1.5"><span>{r.type}{r.order_no ? ` · ${r.order_no}` : ""} · {formatDhaka(r.created_at)}</span><span className="num">{r.type === "paid" ? "−" : "+"}{formatTaka(r.amount)}</span></li>)}
      </ul>
    </div>
  );
}
