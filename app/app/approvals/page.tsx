import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { decideApprovalAction } from "@/app/app/actions";
import { ActionButton } from "@/components/jhuri/action-button";
import { EmptyState, PageHeader, StatusBadge } from "@/components/jhuri/brand";
import { requireSeller, withShop } from "@/lib/context";
import { formatDhaka, formatTaka } from "@/lib/domain/text";

export default async function ApprovalsPage() {
  const ctx = await requireSeller(["owner", "staff"]);
  const t = await getTranslations();
  const rows = await withShop(ctx, (tx) => tx.query<{ id: string; action: string; reason: string; payload: Record<string, unknown>; status: string; created_at: Date; decided_at: Date | null }>(
    "select id, action, reason, payload, status, created_at, decided_at from approvals where shop_id=$1 order by (status='pending') desc, created_at desc limit 60", [ctx.shop.id]));
  const pending = rows.filter((r) => r.status === "pending");
  const done = rows.filter((r) => r.status !== "pending");
  return (
    <div className="space-y-5">
      <PageHeader title={t("approvals.title")} sub="Money, refunds, payouts, big or risky orders and marketing always wait for a person." />
      {pending.length === 0 ? <EmptyState text={t("approvals.empty")} /> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {pending.map((a) => (
            <li key={a.id} className="receipt space-y-2 p-4">
              <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">{t(`approvals.${a.action}`)}</h2><StatusBadge status="pending" label={t("status.pending")} /></div>
              <p className="text-sm">{a.reason}</p>
              <p className="text-xs text-muted-foreground">
                {typeof a.payload.order_no === "string" && <Link className="order-no underline" href={`/app/orders/${a.payload.order_id}`}>{a.payload.order_no}</Link>}
                {typeof a.payload.amount === "number" && <span className="num"> {formatTaka(a.payload.amount)}</span>} · {formatDhaka(a.created_at)}
              </p>
              <div className="flex gap-2">
                <ActionButton action={decideApprovalAction.bind(null, a.id, true)} label={t("common.approve")} done={t("status.approved")} />
                <ActionButton action={decideApprovalAction.bind(null, a.id, false)} label={t("common.reject")} variant="outline" done={t("status.rejected")} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold">History</h2>
          <ul className="divide-y divide-border rounded-lg border border-border bg-white text-sm">
            {done.map((a) => <li key={a.id} className="flex items-center justify-between gap-2 px-4 py-2"><span>{t(`approvals.${a.action}`)} · <span className="text-muted-foreground">{a.reason}</span></span><StatusBadge status={a.status} label={t(`status.${a.status}`)} /></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
