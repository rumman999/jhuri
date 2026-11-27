import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/jhuri/brand";
import { SettingsForm } from "@/components/jhuri/forms";
import { requireSeller, withShop } from "@/lib/context";

export default async function SettingsPage() {
  const ctx = await requireSeller(["owner"]);
  const t = await getTranslations("settings");
  const [s] = await withShop(ctx, (tx) => tx.query<{ fee_inside_dhaka: number; fee_sub_dhaka: number; fee_outside_dhaka: number; ai_daily_cap: number }>("select fee_inside_dhaka, fee_sub_dhaka, fee_outside_dhaka, ai_daily_cap from shop_settings where shop_id=$1", [ctx.shop.id]));
  const bv = ctx.shop.brand_voice as { tone?: string; signoff?: string };
  return (<div className="max-w-xl"><PageHeader title={t("title")} sub="Only the shop owner can see this page." /><SettingsForm initial={{ ...s, tone: bv.tone ?? "", signoff: bv.signoff ?? "" }} /></div>);
}
