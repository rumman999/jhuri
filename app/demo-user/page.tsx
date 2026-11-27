import { asService } from "@/lib/db";
import { variantOptions } from "@/lib/queries";
import { SHOP_RINA } from "@/lib/seed/constants";
import { DemoClient } from "./demo-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Live demo", description: "Split-screen demo: a customer's WhatsApp on the left, Rina's Jhuri app on the right." };

export default async function DemoUserPage() {
  const demoOn = process.env.DEMO_MODE === "true";
  const data = demoOn
    ? await asService(async (tx) => {
        const [p] = await tx.query<{ id: string }>("select id from products where shop_id=$1 and code='SR-12'", [SHOP_RINA]);
        return { variants: await variantOptions(tx, SHOP_RINA), sr12: p?.id ?? null };
      })
    : { variants: [], sr12: null };
  return <DemoClient demoOn={demoOn} variants={data.variants} sr12ProductId={data.sr12} />;
}
