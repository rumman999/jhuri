import { PageHeader } from "@/components/jhuri/brand";
import { ManualOrderForm } from "@/components/jhuri/forms";
import { requireSeller, withShop } from "@/lib/context";
import { variantOptions } from "@/lib/queries";

export default async function NewOrderPage() {
  const ctx = await requireSeller(["owner", "staff"]);
  const variants = await withShop(ctx, (tx) => variantOptions(tx, ctx.shop.id));
  return (<div><PageHeader title="New order" sub="For phone calls and walk-ins. Prices come from your catalogue." /><ManualOrderForm variants={variants} /></div>);
}
