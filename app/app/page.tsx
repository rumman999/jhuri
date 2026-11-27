import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { BadgeCheck, ChevronRight, CreditCard, PackageOpen, ReceiptText, Truck } from "lucide-react";
import { PageHeader } from "@/components/jhuri/brand";
import { InsightsCard } from "@/components/jhuri/insights-card";
import { SalesChart } from "@/components/jhuri/sales-chart";
import { baseUrl, requireSeller, withShop } from "@/lib/context";
import { formatTaka } from "@/lib/domain/text";
import { lowStock, metrics, salesSeries, todayCounts } from "@/lib/queries";
import { runtime } from "@/lib/services/core";
import { runTimers } from "@/lib/services/timers";

export default async function TodayPage() {
  const ctx = await requireSeller();
  const t = await getTranslations();
  if (ctx.role === "reseller") return <ResellerToday name={ctx.name} />;
  const url = await baseUrl();
  const data = await withShop(ctx, async (tx) => {
    await runTimers(tx, ctx.shop.id, url); // lazy automations
    const rt = await runtime(tx, ctx.shop.id);
    return {
      counts: await todayCounts(tx, ctx.shop.id),
      d7: await salesSeries(tx, ctx.shop.id, 7, rt.now),
      d30: await salesSeries(tx, ctx.shop.id, 30, rt.now),
      m: await metrics(tx, ctx.shop.id),
      low: await lowStock(tx, ctx.shop.id),
    };
  });
  const tiles = [
    { key: "toConfirm", n: data.counts.to_confirm, href: "/app/orders?status=draft", icon: ReceiptText },
    { key: "toCheck", n: data.counts.to_check, href: "/app/payments", icon: CreditCard },
    { key: "toShip", n: data.counts.to_ship, href: "/app/orders?status=confirmed", icon: Truck },
    { key: "lowStock", n: data.counts.low_stock, href: "/app/products?low=1", icon: PackageOpen },
    { key: "approvals", n: data.counts.approvals, href: "/app/approvals", icon: BadgeCheck },
  ] as const;
  return (
    <div className="space-y-5">
      <PageHeader title={t("today.greeting", { name: ctx.name.split(" ")[0] })} sub={ctx.shop.name} />
      <section aria-label={t("nav.today")} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map(({ key, n, href, icon: Icon }) => (
          <Link key={key} href={href} className="receipt group flex min-h-24 flex-col justify-between p-3 hover:border-brand">
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Icon className="size-4" aria-hidden /> {t(`today.${key}`)}
            </span>
            <span className="flex items-end justify-between">
              <span className={`num text-3xl font-semibold ${n > 0 && key !== "lowStock" ? "text-ink" : "text-muted-foreground"}`}>{n}</span>
              <ChevronRight className="size-4 text-muted-foreground group-hover:text-brand" aria-hidden />
            </span>
          </Link>
        ))}
      </section>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <SalesChart d7={data.d7} d30={data.d30} labels={{ days7: t("today.days7"), days30: t("today.days30"), sales: t("today.sales") }} />
        <div className="grid gap-3">
          <div className="receipt p-4">
            <div className="text-sm text-muted-foreground">{t("today.captureRate")}</div>
            <div className="num text-3xl font-semibold">{data.m.captureRate}%</div>
            <p className="text-xs text-muted-foreground">{t("today.captureHelp")} · {data.m.captured}/{data.m.intentConvs}</p>
          </div>
          <div className="receipt p-4">
            <div className="text-sm text-muted-foreground">{t("today.minutesSaved")}</div>
            <div className="num text-3xl font-semibold">{data.m.minutesSaved}</div>
            <p className="text-xs text-muted-foreground">{t("today.minutesHelp")} · {data.m.autoOrders}×3 + {data.m.autoPayments}×2</p>
          </div>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <InsightsCard title={t("today.insights")} cta={t("today.insightsCta")} />
        <div className="receipt p-4">
          <h2 className="mb-2 font-semibold">{t("today.lowStock")}</h2>
          {data.low.length ? (
            <ul className="divide-y divide-dashed divide-input">
              {data.low.map((v) => (
                <li key={v.id} className="flex items-center justify-between py-2 text-sm">
                  <span><span className="order-no">{v.code}</span> {[v.color, v.size].filter(Boolean).join(" · ")}</span>
                  <span className={`num font-medium ${v.available <= 0 ? "text-st-red" : "text-st-amber"}`}>{v.available}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t("today.allClear")}</p>
          )}
        </div>
      </div>
    </div>
  );
}

async function ResellerToday({ name }: { name: string }) {
  const t = await getTranslations();
  const ctx = await requireSeller(["reseller"]);
  const r = await withShop(ctx, async (tx) => {
    const [o] = await tx.query<{ n: number; sales: number }>("select count(*)::int n, coalesce(sum(subtotal),0)::bigint sales from orders where reseller_id=$1", [ctx.userId]);
    const [c] = await tx.query<{ earned: number; paid: number }>(
      "select coalesce(sum(amount) filter (where type='earned'),0)::bigint earned, coalesce(sum(amount) filter (where type='paid'),0)::bigint paid from commission_ledger where reseller_id=$1", [ctx.userId]);
    return { orders: o.n, sales: Number(o.sales), earned: Number(c.earned), paid: Number(c.paid) };
  });
  return (
    <div className="space-y-4">
      <PageHeader title={t("today.greeting", { name: name.split(" ")[0] })} sub={ctx.shop.name} />
      <div className="grid grid-cols-2 gap-3">
        <div className="receipt p-4"><div className="text-sm text-muted-foreground">{t("nav.orders")}</div><div className="num text-3xl font-semibold">{r.orders}</div></div>
        <div className="receipt p-4"><div className="text-sm text-muted-foreground">{t("today.sales")}</div><div className="num text-3xl font-semibold">{formatTaka(r.sales)}</div></div>
        <div className="receipt p-4"><div className="text-sm text-muted-foreground">{t("nav.commission")}</div><div className="num text-3xl font-semibold">{formatTaka(r.earned - r.paid)}</div></div>
      </div>
      <Link href="/app/catalog" className="inline-flex min-h-11 items-center rounded-lg bg-brand px-4 font-medium text-white">{t("nav.catalog")}</Link>
    </div>
  );
}
