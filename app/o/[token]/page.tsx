import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Logo, Pill } from "@/components/jhuri/brand";
import { LangToggle } from "@/components/jhuri/client-bits";
import { OrderView } from "@/components/jhuri/order-view";
import { asService } from "@/lib/db";
import { loadPublicOrder, toPublic } from "@/lib/public-order";
import { UserError } from "@/lib/services/core";
import { runTimers } from "@/lib/services/timers";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your order", robots: { index: false, follow: false } };

export default async function PublicOrderPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await getTranslations("common");
  let order;
  try {
    order = await asService(async (tx) => {
      const first = await loadPublicOrder(tx, token);
      await runTimers(tx, first.shopId);
      return toPublic(await loadPublicOrder(tx, token));
    });
  } catch (e) {
    if (e instanceof UserError) notFound();
    throw e;
  }
  return (
    <main id="main" className="mx-auto min-h-dvh max-w-md px-4 py-4">
      <div className="mb-4 flex items-center justify-between">
        <Logo />
        <div className="flex items-center gap-2">
          {order.isDemo && <Pill tone="amber">{t("demoBadge")}</Pill>}
          <LangToggle />
        </div>
      </div>
      <OrderView initial={order} />
    </main>
  );
}
