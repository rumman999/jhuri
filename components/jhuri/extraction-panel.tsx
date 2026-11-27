"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Check, ScanText, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { createOrderFromChatAction, extractMessageAction } from "@/app/app/actions";
import type { Extraction } from "@/lib/agents/message";
import { formatTaka } from "@/lib/domain/text";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pill } from "./brand";

export interface VariantOption {
  id: string;
  code: string;
  label: string;
  price: number;
  available: number;
}

export interface CreatedOrder {
  orderId: string;
  orderNo: string;
  token: string;
  link: string;
  status: string;
  linkStatus: string;
  total: number;
}

export interface ExtractionControls {
  extract: () => Promise<Extraction | null>;
  create: () => Promise<CreatedOrder | null>;
}

export function ExtractionPanel({ messageId, conversationId, variants, onCreated, controlsRef }: {
  messageId: string;
  conversationId: string;
  variants: VariantOption[];
  onCreated?: (o: CreatedOrder) => void;
  controlsRef?: (c: ExtractionControls) => void;
}) {
  const t = useTranslations("inbox");
  const tz = useTranslations("shipping");
  const to = useTranslations("orders");
  const tc = useTranslations("common");
  const [ex, setEx] = useState<Extraction | null>(null);
  const [form, setForm] = useState({ variantId: "", qty: 1, name: "", phone: "", address: "", paymentMode: "prepaid" as "prepaid" | "cod" | "cod_advance" });
  const [created, setCreated] = useState<CreatedOrder | null>(null);
  const [pending, start] = useTransition();
  const idem = useRef(`chat-${messageId}-${Math.random().toString(36).slice(2, 10)}`);

  const runExtract = useCallback(async () => {
    const r = await extractMessageAction(messageId);
    if (!r.ok) { toast.error(r.error); return null; }
    const d = r.data;
    setEx(d);
    setForm((f) => ({
      ...f,
      variantId: d.variant?.variant_id ?? f.variantId,
      qty: d.fields.qty ?? 1,
      name: d.fields.name ?? "",
      phone: d.fields.phone ? "0" + d.fields.phone.slice(4) : "",
      address: d.fields.address ?? "",
      paymentMode: d.fields.zone === "outside_dhaka" ? "cod_advance" : "prepaid",
    }));
    return d;
  }, [messageId]);

  const formRef = useRef(form);
  formRef.current = form;
  const exRef = useRef(ex);
  exRef.current = ex;

  const runCreate = useCallback(async () => {
    const f = formRef.current;
    if (!f.variantId) { toast.error("Pick the product variant"); return null; }
    const r = await createOrderFromChatAction({ conversationId, variantId: f.variantId, qty: f.qty, name: f.name, phone: f.phone, address: f.address, district: exRef.current?.fields.district ?? null, paymentMode: f.paymentMode, idempotencyKey: idem.current });
    if (!r.ok) { toast.error(r.error); return null; }
    const o = r.data as CreatedOrder;
    setCreated(o);
    onCreated?.(o);
    toast.success(`${o.orderNo} ✓`);
    return o;
  }, [conversationId, onCreated]);

  useEffect(() => { controlsRef?.({ extract: runExtract, create: runCreate }); }, [controlsRef, runExtract, runCreate]);

  const selected = useMemo(() => variants.find((v) => v.id === form.variantId), [variants, form.variantId]);
  const checkOk = (name: string) => ex?.checks.find((c) => c.name === name)?.ok ?? false;

  if (!ex) {
    return (
      <div className="receipt p-4">
        <Button className="w-full" disabled={pending} onClick={() => start(async () => { await runExtract(); })}>
          <ScanText aria-hidden /> {pending ? t("extracting") : t("extract")}
        </Button>
      </div>
    );
  }

  const Row = ({ label, value, ok }: { label: string; value: React.ReactNode; ok: boolean }) => (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="flex items-center gap-1.5 text-right text-sm font-medium">
        <span>{value || "—"}</span>
        {ok ? <Check className="size-4 text-st-emerald" aria-label="checked" /> : <X className="size-4 text-st-red" aria-label="not checked" />}
      </dd>
    </div>
  );

  return (
    <div className="receipt space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t("extraction")}</h2>
        <div className="flex flex-wrap gap-1.5">
          <Pill tone={ex.confidence >= 75 ? "emerald" : ex.confidence >= 50 ? "amber" : "red"}>{t("confidence", { value: ex.confidence })}</Pill>
          {ex.source === "rules" ? <Pill tone="amber" icon={TriangleAlert}>{t("fallbackRules")}</Pill> : <Pill tone="stone">{ex.keyAlias}</Pill>}
        </div>
      </div>
      <dl className="divide-y divide-dashed divide-input">
        <Row label={t("intent")} value={ex.fields.intent.replace("_", " ")} ok={ex.fields.intent === "order"} />
        <Row label={t("fieldProduct")} value={<span className="order-no">{ex.fields.product_code}</span>} ok={checkOk("code_exists")} />
        <Row label={t("fieldVariant")} value={[ex.variant?.color ?? ex.fields.color, ex.variant?.size ?? ex.fields.size].filter(Boolean).join(" · ")} ok={checkOk("variant_in_stock")} />
        <Row label={t("fieldQty")} value={ex.fields.qty ?? 1} ok={(ex.fields.qty ?? 1) > 0} />
        <Row label={t("fieldName")} value={ex.fields.name} ok={!!ex.fields.name} />
        <Row label={t("fieldPhone")} value={<span className="num">{ex.fields.phone}</span>} ok={checkOk("phone_valid")} />
        <Row label={t("fieldDistrict")} value={ex.fields.district} ok={checkOk("district_known")} />
        <Row label={t("fieldZone")} value={ex.fields.zone ? tz(`zone_${ex.fields.zone}`) : null} ok={!!ex.fields.zone} />
      </dl>

      {created ? (
        <div className="space-y-1 rounded-md bg-st-teal-bg p-3 text-sm text-st-teal">
          <p className="font-medium"><span className="order-no">{created.orderNo}</span> · {formatTaka(created.total)}</p>
          <p>{created.linkStatus === "sent" ? "Order link sent in chat" : created.linkStatus === "blocked_window" ? "Link not sent (window closed) — copy it below" : created.status === "draft" ? "Waiting for your approval" : ""}</p>
          <a href={`/app/orders/${created.orderId}`} className="underline">{tc("view")}</a>
        </div>
      ) : (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); start(async () => { await runCreate(); }); }}>
          <div className="grid gap-1.5">
            <Label htmlFor={`v-${messageId}`}>{t("fieldProduct")}</Label>
            <select id={`v-${messageId}`} className="h-11 rounded-lg border border-input bg-white px-3" value={form.variantId} onChange={(e) => setForm({ ...form, variantId: e.target.value })} required>
              <option value="">—</option>
              {variants.map((v) => <option key={v.id} value={v.id} disabled={v.available <= 0}>{v.label} · {formatTaka(v.price)} · {v.available}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-[80px_1fr] gap-2">
            <div className="grid gap-1.5"><Label htmlFor={`q-${messageId}`}>{t("fieldQty")}</Label><Input id={`q-${messageId}`} type="number" min={1} max={20} value={form.qty} onChange={(e) => setForm({ ...form, qty: Number(e.target.value) || 1 })} /></div>
            <div className="grid gap-1.5"><Label htmlFor={`n-${messageId}`}>{t("fieldName")}</Label><Input id={`n-${messageId}`} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} /></div>
          </div>
          <div className="grid gap-1.5"><Label htmlFor={`p-${messageId}`}>{t("fieldPhone")}</Label><Input id={`p-${messageId}`} inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required className="num" /></div>
          <div className="grid gap-1.5"><Label htmlFor={`a-${messageId}`}>{t("fieldAddress")}</Label><Input id={`a-${messageId}`} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} required minLength={4} /></div>
          <div className="grid gap-1.5">
            <Label htmlFor={`m-${messageId}`}>{to("payment")}</Label>
            <select id={`m-${messageId}`} className="h-11 rounded-lg border border-input bg-white px-3" value={form.paymentMode} onChange={(e) => setForm({ ...form, paymentMode: e.target.value as typeof form.paymentMode })}>
              <option value="prepaid">{to("mode_prepaid")}</option>
              <option value="cod">{to("mode_cod")}</option>
              <option value="cod_advance">{to("mode_cod_advance")}</option>
            </select>
          </div>
          {selected && <p className="num text-sm text-muted-foreground">{formatTaka(selected.price * form.qty)} + delivery</p>}
          <Button type="submit" className="w-full" size="lg" disabled={pending}>{t("createOrder")}</Button>
        </form>
      )}
    </div>
  );
}
