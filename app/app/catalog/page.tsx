import { PageHeader } from "@/components/jhuri/brand";
import { ResellerOrderForm } from "@/components/jhuri/forms";
import { requireSeller, withShop } from "@/lib/context";
import { formatTaka } from "@/lib/domain/text";

export default async function CatalogPage() {
  const ctx = await requireSeller(["reseller"]);
  const rows = await withShop(ctx, (tx) => tx.query<{ id: string; code: string; title_en: string; title_bn: string; price: number; reseller_price: number; vid: string; color: string | null; size: string | null; available: number }>(
    `select p.id, p.code, p.title_en, p.title_bn, p.price, r.reseller_price, v.id vid, v.color, v.size, (v.stock_qty - v.reserved_qty) available
     from reseller_products r join products p on p.id=r.product_id join variants v on v.product_id=p.id where r.reseller_id=$1 order by p.code`, [ctx.userId]));
  const products = [...new Map(rows.map((r) => [r.id, r])).values()];
  return (
    <div className="space-y-4">
      <PageHeader title="My catalog" sub={`Products ${ctx.shop.name} shared with you. You only see these.`} />
      <ul className="grid gap-3 md:grid-cols-2">
        {products.map((p) => (
          <li key={p.id} className="receipt p-4">
            <div className="flex justify-between gap-2"><span><span className="order-no font-semibold">{p.code}</span> {p.title_en}</span><span className="num font-semibold">{formatTaka(p.reseller_price)}</span></div>
            <p className="font-bangla text-sm text-muted-foreground">{p.title_bn} · shop price {formatTaka(p.price)}</p>
            <ResellerOrderForm product={{ id: p.id, code: p.code, reseller_price: p.reseller_price, variants: rows.filter((r) => r.id === p.id).map((r) => ({ id: r.vid, label: [r.color, r.size].filter(Boolean).join(" · ") || "standard", available: r.available })) }} />
          </li>
        ))}
      </ul>
    </div>
  );
}
