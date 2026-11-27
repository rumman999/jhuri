"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Download, ImageUp, ShieldCheck, Trash2, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { PublicOrder } from "@/lib/public-order";
import { formatDhaka, formatTaka } from "@/lib/domain/text";
import { BasketMark, StatusBadge } from "./brand";

type PayResult = { status: string; reason?: string; read?: { trxId: string; amount: number | null } };

async function post(url: string, body: unknown, isForm = false) {
  const r = await fetch(url, isForm ? { method: "POST", body: body as FormData } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ ok: false, error: "Network error" }));
  if (!r.ok || !j.ok) throw new Error(j.error ?? "Something went wrong");
  return j.data;
}

/**
 * Customer's private order page. Also embedded in the demo's phone mockup.
 * `demoHooks` lets the demo drive uploads/typing programmatically.
 */
export function OrderView({ initial, compact, onChange, demoRef }: {
  initial: PublicOrder;
  compact?: boolean;
  onChange?: (o: PublicOrder) => void;
  demoRef?: (api: { uploadUrl: (url: string) => Promise<PayResult>; typeTrx: (trx: string) => Promise<PayResult>; refresh: () => Promise<void> }) => void;
}) {
  const t = useTranslations("order");
  const ts = useTranslations("status");
  const tz = useTranslations("shipping");
  const locale = useLocale() as "bn" | "en";
  const [o, setO] = useState(initial);
  const [trx, setTrx] = useState("");
  const [msg, setMsg] = useState<{ tone: "ok" | "warn" | "info"; text: string } | null>(null);
  const [pending, start] = useTransition();

  const refresh = useCallback(async () => {
    const r = await fetch(`/api/public/orders/${o.token}`, { cache: "no-store" });
    const j = await r.json();
    if (j.ok) {
      setO(j.data);
      onChange?.(j.data);
    }
  }, [o.token, onChange]);

  const explain = useCallback((r: PayResult) => {
    if (r.status === "verified") setMsg({ tone: "ok", text: t("paid") });
    else if (r.status === "type_trx") setMsg({ tone: "warn", text: t("typeInstead") });
    else if (r.status === "pending" || r.status === "mismatch" || r.status === "duplicate") setMsg({ tone: "info", text: t("pendingReview") });
  }, [t]);

  const submitTrx = useCallback(async (value: string) => {
    const r: PayResult = await post(`/api/public/orders/${o.token}/trx`, { trxId: value });
    explain(r);
    await refresh();
    return r;
  }, [o.token, explain, refresh]);

  const uploadFile = useCallback(async (file: Blob) => {
    const fd = new FormData();
    fd.append("file", file, "screenshot.png");
    setMsg({ tone: "info", text: t("checking") });
    const r: PayResult = await post(`/api/public/orders/${o.token}/screenshot`, fd, true);
    explain(r);
    await refresh();
    return r;
  }, [o.token, explain, refresh, t]);

  useEffect(() => {
    demoRef?.({
      uploadUrl: async (url) => uploadFile(await (await fetch(url)).blob()),
      typeTrx: (v) => submitTrx(v),
      refresh,
    });
  }, [demoRef, uploadFile, submitTrx, refresh]);

  const waiting = o.status === "awaiting_payment";
  const codDue = o.total - o.advanceDue;
  return (
    <div className={compact ? "space-y-3 text-[15px]" : "space-y-4"}>
      <div className="receipt p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-sm font-medium text-brand"><BasketMark className="size-5" /> {t("from", { shop: o.shopName })}</div>
            <h1 className={compact ? "text-lg font-semibold" : "text-2xl font-semibold"}>{t("hello", { name: o.name.split(" ")[0] })}</h1>
          </div>
          <span className="order-no text-sm">{o.orderNo}</span>
        </div>
        <div className="mt-2"><StatusBadge status={o.status} label={ts(o.status)} /></div>
        <div className="receipt-divider my-3" />
        <ul className="num space-y-1 text-sm">
          {o.items.map((i) => (
            <li key={i.label} className="flex justify-between gap-2"><span>{i.label} ×{i.qty}</span><span>{formatTaka(i.unitPrice * i.qty, locale)}</span></li>
          ))}
          <li className="flex justify-between text-muted-foreground"><span>{o.zone ? tz(`zone_${o.zone}`) : ""}</span><span>{formatTaka(o.deliveryFee, locale)}</span></li>
        </ul>
        <div className="receipt-divider my-3" />
        <div className="num flex justify-between font-semibold"><span>{locale === "bn" ? "মোট" : "Total"}</span><span>{formatTaka(o.total, locale)}</span></div>
        <p className="mt-1 text-xs text-muted-foreground">{t("phone")}: <span className="num">{o.phoneMasked}</span></p>
      </div>

      {waiting && (
        <div className="receipt space-y-3 p-4">
          <h2 className="font-semibold">{t("payNow", { amount: formatTaka(o.advanceDue, locale) })}</h2>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>{t("step1")}</li>
            <li>{t("step2", { amount: formatTaka(o.advanceDue, locale), number: o.payNumber ?? "—" })}</li>
            <li>{t("step3")}</li>
          </ol>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                try { await submitTrx(trx); } catch (err) { toast.error((err as Error).message); }
              });
            }}
          >
            <div className="grid flex-1 gap-1">
              <Label htmlFor={`trx-${o.token}`} className="sr-only">{t("trxLabel")}</Label>
              <Input id={`trx-${o.token}`} value={trx} onChange={(e) => setTrx(e.target.value.toUpperCase())} placeholder={t("trxLabel")} autoComplete="off" inputMode="text" maxLength={12} className="order-no" />
            </div>
            <Button type="submit" disabled={pending || trx.length < 8}>{t("submitTrx")}</Button>
          </form>
          <label className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-input bg-white px-3 text-sm font-medium hover:bg-muted">
            <ImageUp className="size-4" aria-hidden /> {t("uploadShot")}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (f.size > 3 * 1024 * 1024) return toast.error("Max 3 MB");
              start(async () => { try { await uploadFile(f); } catch (err) { toast.error((err as Error).message); setMsg(null); } });
            }} />
          </label>
        </div>
      )}
      {msg && !(msg.tone === "ok" && !waiting) && (
        <p role="status" className={`rounded-md p-3 text-sm ${msg.tone === "ok" ? "bg-st-emerald-bg text-st-emerald" : msg.tone === "warn" ? "bg-st-amber-bg text-st-amber" : "bg-muted"}`}>{msg.text}</p>
      )}
      {!waiting && o.payments.some((p) => p.status === "verified") && (
        <p className="flex items-center gap-2 rounded-md bg-st-emerald-bg p-3 text-sm text-st-emerald"><CheckCircle2 className="size-4" aria-hidden /> {t("paid")}</p>
      )}
      {codDue > 0 && !["delivered", "cancelled", "returned"].includes(o.status) && !waiting && (
        <p className="text-sm text-muted-foreground">{t("codNote", { amount: formatTaka(codDue, locale) })}</p>
      )}

      {o.shipment && (
        <div className="receipt p-4">
          <h2 className="mb-2 flex items-center gap-2 font-semibold"><Truck className="size-4" aria-hidden /> {t("tracking")}</h2>
          <p className="text-sm"><span className="capitalize">{o.shipment.courier}</span> · <span className="order-no">{o.shipment.trackingNo}</span></p>
          <ol className="mt-2 space-y-1.5 border-l-2 border-dashed border-input pl-3 text-sm">
            {o.shipment.events.map((e) => (
              <li key={e.status + e.at}><span className="font-medium">{ts(e.status)}</span> <span className="text-muted-foreground">· {formatDhaka(e.at, {}, locale)}</span></li>
            ))}
          </ol>
        </div>
      )}

      {!compact && <PrivacyBox o={o} onChange={refresh} />}
    </div>
  );
}

function PrivacyBox({ o, onChange }: { o: PublicOrder; onChange: () => Promise<void> }) {
  const t = useTranslations("order");
  const [req, setReq] = useState<{ id: string; type: "export" | "delete"; otp: string; to: string } | null>(null);
  const [code, setCode] = useState("");
  const [pending, start] = useTransition();
  const ask = (type: "export" | "delete") => start(async () => {
    try {
      const d = await post(`/api/public/orders/${o.token}/privacy`, { step: "request", type });
      setReq({ id: d.requestId, type, otp: d.simulatedOtp, to: d.sentTo });
    } catch (e) { toast.error((e as Error).message); }
  });
  const verify = () => start(async () => {
    try {
      const d = await post(`/api/public/orders/${o.token}/privacy`, { step: "verify", requestId: req!.id, otp: code });
      if (d.type === "export") {
        const blob = new Blob([JSON.stringify(d.data, null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `jhuri-my-data-${o.orderNo}.json`;
        a.click();
      } else toast.success("Your personal data was deleted.");
      setReq(null); setCode("");
      await onChange();
    } catch (e) { toast.error((e as Error).message); }
  });
  return (
    <div className="receipt space-y-3 p-4">
      <h2 className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-4" aria-hidden /> {t("privacy")}</h2>
      <ConsentRow o={o} purpose="order_updates" label="Order updates & thank-you message" initial={o.orderUpdatesConsent} />
      <ConsentRow o={o} purpose="marketing" label="Offers and new arrivals" initial={o.marketingConsent} />
      {req ? (
        <div className="space-y-2">
          <p className="text-sm">{t("otpSent", { phone: req.to })} <span className="order-no rounded bg-marigold-soft px-1.5">{req.otp}</span></p>
          <div className="flex gap-2">
            <Input aria-label={t("enterOtp")} placeholder={t("enterOtp")} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" className="order-no" />
            <Button disabled={pending || code.length !== 6} onClick={verify} variant={req.type === "delete" ? "destructive" : "default"}>OK</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={pending} onClick={() => ask("export")}><Download aria-hidden /> {t("export")}</Button>
          <Button variant="outline" size="sm" disabled={pending} onClick={() => ask("delete")}><Trash2 aria-hidden /> {t("delete")}</Button>
        </div>
      )}
    </div>
  );
}

function ConsentRow({ o, purpose, label, initial }: { o: PublicOrder; purpose: string; label: string; initial: boolean }) {
  const [on, setOn] = useState(initial);
  return (
    <label className="flex min-h-11 items-center justify-between gap-3 text-sm">
      <span>{label}</span>
      <Switch checked={on} onCheckedChange={async (v: boolean) => {
        setOn(v);
        try { await post(`/api/public/orders/${o.token}/consent`, { purpose, granted: v }); } catch (e) { setOn(!v); toast.error((e as Error).message); }
      }} />
    </label>
  );
}
