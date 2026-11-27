import { notFound } from "next/navigation";
import { BasketMark } from "@/components/jhuri/brand";
import { PrintButton } from "@/components/jhuri/client-bits";
import { requireSeller, withShop } from "@/lib/context";
import { formatDhaka, formatTaka } from "@/lib/domain/text";

/** Invoice + packing slip, print-friendly (A5/thermal-ish width). */
export default async function PrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requireSeller(["owner", "staff"]);
  const d = await withShop(ctx, async (tx) => {
    const [o] = await tx.query<{ order_no: string; created_at: Date; ship_name: string; ship_phone: string; ship_address: string; ship_district: string; subtotal: number; delivery_fee: number; total: number; advance_due: number; payment_mode: string }>(
      "select order_no, created_at, ship_name, ship_phone, ship_address, ship_district, subtotal, delivery_fee, total, advance_due, payment_mode from orders where id=$1 and shop_id=$2", [id, ctx.shop.id]);
    if (!o) return null;
    const items = await tx.query<{ code: string; title_en: string; title_bn: string; color: string | null; size: string | null; qty: number; unit_price: number }>(
      "select p.code, p.title_en, p.title_bn, v.color, v.size, i.qty, i.unit_price from order_items i join variants v on v.id=i.variant_id join products p on p.id=v.product_id where i.order_id=$1", [id]);
    const [s] = await tx.query<{ courier: string; tracking_no: string }>("select courier, tracking_no from shipments where order_id=$1 limit 1", [id]);
    return { o, items, s };
  });
  if (!d) notFound();
  const { o, items, s } = d;
  const cod = o.total - o.advance_due;
  return (
    <div className="mx-auto max-w-md space-y-4">
      <div className="no-print flex justify-end"><PrintButton label="Print" /></div>
      {[false, true].map((slip) => (
        <article key={String(slip)} className="receipt p-5 print:break-after-page">
          <header className="flex items-center justify-between">
            <span className="flex items-center gap-2 font-semibold"><BasketMark className="size-6" /> {ctx.shop.name}</span>
            <span className="text-xs uppercase tracking-wide text-muted-foreground">{slip ? "Packing slip" : "Invoice"}</span>
          </header>
          <p className="order-no mt-1 text-lg">{o.order_no}</p>
          <p className="text-xs text-muted-foreground">{formatDhaka(o.created_at, { year: "numeric" })}</p>
          <div className="receipt-divider my-3" />
          <p className="font-medium">{o.ship_name}</p>
          <p className="num">{o.ship_phone?.replace(/^\+88/, "")}</p>
          <p>{o.ship_address}, {o.ship_district}</p>
          {s && <p className="mt-1 text-sm capitalize">{s.courier} · <span className="order-no">{s.tracking_no}</span></p>}
          <div className="receipt-divider my-3" />
          <ul className="num space-y-1 text-sm">
            {items.map((i) => (
              <li key={i.code + i.color + i.size} className="flex justify-between gap-2">
                <span>{slip && <span className="mr-1 inline-block size-3.5 border border-ink align-middle" aria-hidden />}<span className="order-no">{i.code}</span> {i.title_en}{i.color ? ` · ${i.color}` : ""}{i.size ? ` · ${i.size}` : ""} ×{i.qty}</span>
                {!slip && <span>{formatTaka(i.unit_price * i.qty)}</span>}
              </li>
            ))}
          </ul>
          {!slip && (
            <>
              <div className="receipt-divider my-3" />
              <dl className="num grid grid-cols-[1fr_auto] gap-y-1 text-sm">
                <dt>Subtotal</dt><dd>{formatTaka(o.subtotal)}</dd>
                <dt>Delivery</dt><dd>{formatTaka(o.delivery_fee)}</dd>
                <dt className="font-semibold">Total</dt><dd className="font-semibold">{formatTaka(o.total)}</dd>
                <dt>Paid</dt><dd>{formatTaka(o.advance_due)}</dd>
              </dl>
            </>
          )}
          <p className="mt-3 rounded-md border-2 border-ink p-2 text-center font-semibold num">{cod > 0 ? `Collect on delivery: ${formatTaka(cod)}` : "Paid — do not collect cash"}</p>
        </article>
      ))}
    </div>
  );
}
