import { getTranslations } from "next-intl/server";
import { EmptyState, PageHeader, Pill } from "@/components/jhuri/brand";
import { CsvImport, StockInput } from "@/components/jhuri/forms";
import { requireSeller, withShop } from "@/lib/context";
import { formatTaka } from "@/lib/domain/text";

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ low?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireSeller(["owner", "staff"]);
  const t = await getTranslations("products");
  const rows = await withShop(ctx, (tx) => tx.query<{ pid: string; code: string; title_en: string; title_bn: string; category: string; vid: string; color: string | null; size: string | null; price: number; stock_qty: number; reserved_qty: number; low_stock_at: number }>(
    `select p.id pid, p.code, p.title_en, p.title_bn, p.category, v.id vid, v.color, v.size, v.price, v.stock_qty, v.reserved_qty, v.low_stock_at
     from products p join variants v on v.product_id=p.id where p.shop_id=$1 ${sp.low ? "and v.stock_qty - v.reserved_qty <= v.low_stock_at" : ""} order by p.code, v.color, v.size`, [ctx.shop.id]));
  const products = [...new Map(rows.map((r) => [r.pid, r])).values()];
  return (
    <div className="space-y-4">
      <PageHeader title={t("title")} sub={sp.low ? t("low") : `${products.length} products`} />
      <CsvImport />
      {products.length === 0 ? <EmptyState text={t("empty")} /> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {products.map((p) => (
            <li key={p.pid} className="receipt p-4">
              <div className="flex items-start justify-between gap-2">
                <div><span className="order-no font-semibold">{p.code}</span> <span className="font-medium">{p.title_en}</span><p className="font-bangla text-sm text-muted-foreground">{p.title_bn}</p></div>
                <span className="num font-semibold">{formatTaka(p.price)}</span>
              </div>
              <div className="receipt-divider my-2" />
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-1 font-normal">Variant</th><th className="font-normal">{t("stock")}</th><th className="font-normal">{t("reserved")}</th><th className="font-normal">{t("available")}</th></tr></thead>
                <tbody>
                  {rows.filter((r) => r.pid === p.pid).map((v) => {
                    const avail = v.stock_qty - v.reserved_qty;
                    return (
                      <tr key={v.vid} className="border-t border-dashed border-input">
                        <td className="py-1.5 capitalize">{[v.color, v.size].filter(Boolean).join(" · ") || "standard"}</td>
                        <td><StockInput variantId={v.vid} value={v.stock_qty} reserved={v.reserved_qty} /></td>
                        <td className="num">{v.reserved_qty}</td>
                        <td className="num">{avail <= v.low_stock_at ? <Pill tone={avail <= 0 ? "red" : "amber"}>{avail}</Pill> : avail}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
