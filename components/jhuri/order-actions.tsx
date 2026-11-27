"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { Ban, Package, Printer, RotateCcw, Truck } from "lucide-react";
import { toast } from "sonner";
import { bookShipmentAction, markReturnedAction, setOrderStatusAction } from "@/app/app/actions";
import { Button } from "@/components/ui/button";
import { CopyButton } from "./client-bits";

export function OrderActions({ orderId, status, link, suggestion, canAct }: {
  orderId: string; status: string; link: string; suggestion: { courier: string; reason: string } | null; canAct: boolean;
}) {
  const t = useTranslations("orders");
  const ts = useTranslations("shipping");
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string; data?: unknown }>, okMsg?: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error);
      else if (okMsg) toast.success(okMsg);
    });
  const courierLabel = suggestion ? suggestion.courier[0].toUpperCase() + suggestion.courier.slice(1) : "";
  return (
    <div className="space-y-3">
      {canAct && suggestion && ["confirmed", "packed"].includes(status) && (
        <div className="receipt space-y-2 p-4">
          <h2 className="font-semibold">{ts("suggest")}</h2>
          <p className="text-sm text-muted-foreground">{suggestion.reason}</p>
          <Button size="lg" className="w-full" disabled={pending} onClick={() => run(() => bookShipmentAction(orderId, suggestion.courier), `${courierLabel} ✓`)}>
            <Truck aria-hidden /> {ts("book", { courier: courierLabel })}
          </Button>
          <div className="flex gap-2 text-sm">
            {["pathao", "steadfast", "redx"].filter((c) => c !== suggestion.courier).map((c) => (
              <button key={c} disabled={pending} className="min-h-9 rounded-md px-2 capitalize underline-offset-4 hover:underline" onClick={() => run(() => bookShipmentAction(orderId, c), "✓")}>{c}</button>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <CopyButton text={link} label={t("copyLink")} />
        <a href={`/app/orders/${orderId}/print`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-white px-3 text-sm font-medium hover:bg-muted"><Printer className="size-3.5" aria-hidden /> {t("print")}</a>
        {canAct && status === "confirmed" && <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setOrderStatusAction(orderId, "packed"))}><Package aria-hidden /> {t("markPacked")}</Button>}
        {canAct && status === "shipped" && <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => markReturnedAction(orderId))}><RotateCcw aria-hidden /> {t("markReturned")}</Button>}
        {canAct && ["draft", "awaiting_payment", "confirmed", "packed"].includes(status) && (
          <Button size="sm" variant="destructive" disabled={pending} onClick={() => {
            const reason = window.prompt(t("cancelOrder"));
            if (reason !== null) run(async () => {
              const r = await setOrderStatusAction(orderId, "cancelled", reason || "Cancelled by seller");
              if (r.ok && (r.data as { pendingApproval?: boolean }).pendingApproval) toast.info("Sent to Approvals");
              return r;
            });
          }}><Ban aria-hidden /> {t("cancelOrder")}</Button>
        )}
      </div>
    </div>
  );
}
