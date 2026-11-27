import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader, Pill } from "@/components/jhuri/brand";
import { requireSeller, withShop } from "@/lib/context";
import { riskScore } from "@/lib/domain/decisions";
import { shopReturnRate } from "@/lib/services/orders";

export default async function CustomersPage() {
  const ctx = await requireSeller(["owner", "staff"]);
  const t = await getTranslations("nav");
  const d = await withShop(ctx, async (tx) => ({
    rate: await shopReturnRate(tx, ctx.shop.id),
    rows: await tx.query<{ id: string; name: string; district: string | null; address: string | null; tags: string[]; orders_count: number; returns_count: number; unreachable_count: number; consent_marketing: boolean; anonymised_at: Date | null }>(
      "select id, name, district, address, tags, orders_count, returns_count, unreachable_count, consent_marketing, anonymised_at from customers where shop_id=$1 order by orders_count desc, name limit 200", [ctx.shop.id]),
  }));
  return (
    <div>
      <PageHeader title={t("customers")} sub={`Shop return rate ${(d.rate * 100).toFixed(0)}% · risk is advice only`} />
      <div className="overflow-x-auto rounded-lg border border-border bg-white">
        <table className="w-full text-sm">
          <thead className="bg-muted text-left"><tr><th className="p-2">Name</th><th className="p-2">District</th><th className="p-2 text-right">Orders</th><th className="p-2 text-right">Returns</th><th className="p-2">Risk (COD)</th><th className="p-2">Marketing</th></tr></thead>
          <tbody>
            {d.rows.map((c) => {
              const r = riskScore({ shopReturnRate: d.rate, customerReturns: c.returns_count, unreachableCount: c.unreachable_count, address: c.address, isFirstOrder: c.orders_count === 0, paymentMode: "cod", orderTotal: 2000 });
              return (
                <tr key={c.id} className="border-t border-border">
                  <td className="p-2"><Link href={`/app/customers/${c.id}`} className="underline">{c.name}</Link> {c.tags.map((tg) => <Pill key={tg} tone="stone" className="ml-1">{tg}</Pill>)}</td>
                  <td className="p-2">{c.district}</td><td className="num p-2 text-right">{c.orders_count}</td><td className="num p-2 text-right">{c.returns_count}</td>
                  <td className="p-2"><Pill tone={r.level === "high" ? "red" : r.level === "medium" ? "amber" : "emerald"}>{r.level} · {r.score}</Pill></td>
                  <td className="p-2">{c.consent_marketing ? "Yes" : "No"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
