import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Plus } from "lucide-react";
import { EmptyState, PageHeader, StatusBadge } from "@/components/jhuri/brand";
import { baseUrl, requireSeller, withShop } from "@/lib/context";
import { formatDhaka, formatTaka } from "@/lib/domain/text";
import { listOrders, type OrderRow } from "@/lib/queries";
import { runTimers } from "@/lib/services/timers";

const STATUSES = ["draft", "awaiting_payment", "confirmed", "packed", "shipped", "delivered", "returned", "cancelled"];
const BOARD = ["draft", "awaiting_payment", "confirmed", "packed", "shipped", "delivered"];

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; view?: string; q?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireSeller();
  const t = await getTranslations();
  const status = STATUSES.includes(sp.status ?? "") ? sp.status : undefined;
  const view = sp.view === "board" ? "board" : "list";
  const url = await baseUrl();
  const rows = await withShop(ctx, async (tx) => {
    if (ctx.role !== "reseller") await runTimers(tx, ctx.shop.id, url);
    return listOrders(tx, ctx.shop.id, { status: view === "board" ? undefined : status, q: sp.q?.slice(0, 40) });
  });
  const qs = (o: Record<string, string | undefined>) => "?" + new URLSearchParams(Object.entries({ status, view, ...o }).filter(([, v]) => v) as [string, string][]).toString();
  return (
    <div>
      <PageHeader
        title={t("orders.title")}
        actions={ctx.role !== "reseller" && <Link href="/app/orders/new" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand px-4 font-medium text-white"><Plus className="size-4" aria-hidden /> {t("orders.new")}</Link>}
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-md border border-border bg-muted p-0.5" role="tablist">
          {(["list", "board"] as const).map((v) => (
            <Link key={v} href={qs({ view: v })} role="tab" aria-selected={view === v} className={`min-h-9 rounded px-3 py-1.5 text-sm ${view === v ? "bg-white font-medium shadow-sm" : "text-muted-foreground"}`}>{t(`orders.${v}`)}</Link>
          ))}
        </div>
        {view === "list" && (
          <nav aria-label="Filter by status" className="flex gap-1 overflow-x-auto">
            <Link href={qs({ status: undefined })} className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-sm ${!status ? "border-brand bg-brand-soft" : "border-border bg-white"}`}>{t("common.all")}</Link>
            {STATUSES.map((s) => <Link key={s} href={qs({ status: s })} className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-sm ${status === s ? "border-brand bg-brand-soft" : "border-border bg-white"}`}>{t(`status.${s}`)}</Link>)}
          </nav>
        )}
        <form className="ml-auto"><input type="hidden" name="view" value={view} /><input name="q" defaultValue={sp.q} placeholder={t("common.search")} aria-label={t("common.search")} className="h-10 rounded-lg border border-input bg-white px-3 text-sm" /></form>
      </div>
      {rows.length === 0 ? <EmptyState text={t("orders.empty")} /> : view === "list" ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((o) => <li key={o.id}><OrderCard o={o} label={t(`status.${o.status}`)} /></li>)}
        </ul>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {BOARD.map((s) => {
            const col = rows.filter((o) => o.status === s);
            return (
              <section key={s} className="w-72 shrink-0 rounded-lg bg-muted p-2" aria-label={t(`status.${s}`)}>
                <h2 className="mb-2 flex items-center justify-between px-1 text-sm font-semibold">{t(`status.${s}`)} <span className="num text-muted-foreground">{col.length}</span></h2>
                <ul className="space-y-2">{col.slice(0, 30).map((o) => <li key={o.id}><OrderCard o={o} label={t(`status.${o.status}`)} /></li>)}</ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function OrderCard({ o, label }: { o: OrderRow; label: string }) {
  return (
    <Link href={`/app/orders/${o.id}`} className="receipt block p-3 hover:border-brand">
      <div className="flex items-center justify-between gap-2">
        <span className="order-no text-sm font-semibold">{o.order_no}</span>
        <StatusBadge status={o.status} label={label} />
      </div>
      <div className="receipt-divider my-2" />
      <p className="truncate text-sm">{o.ship_name ?? "—"} <span className="text-muted-foreground">· {o.ship_district ?? ""}</span></p>
      <p className="truncate text-sm text-muted-foreground">{o.items}</p>
      <div className="mt-1 flex items-center justify-between text-sm">
        <span className="text-xs text-muted-foreground">{formatDhaka(o.created_at)}</span>
        <span className="num font-semibold">{formatTaka(o.total)}</span>
      </div>
    </Link>
  );
}
