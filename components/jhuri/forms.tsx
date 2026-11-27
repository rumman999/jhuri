"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { draftPostAction, savePostAction, createManualOrderAction } from "@/app/app/actions";
import { importCsvAction, saveSettingsAction, updateStockAction, startLiveAction, resellerOrderAction } from "@/app/app/more-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatTaka } from "@/lib/domain/text";
import { Pill } from "./brand";

export function StockInput({ variantId, value, reserved }: { variantId: string; value: number; reserved: number }) {
  const [v, setV] = useState(String(value));
  const [pending, start] = useTransition();
  const router = useRouter();
  const save = () => {
    const n = Number(v);
    if (n === value || Number.isNaN(n)) return;
    start(async () => {
      const r = await updateStockAction(variantId, n);
      if (!r.ok) { toast.error(r.error); setV(String(value)); } else { toast.success("Stock saved"); router.refresh(); }
    });
  };
  return <Input aria-label="Stock" type="number" min={reserved} value={v} disabled={pending} onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === "Enter" && save()} className="num h-10 w-20" />;
}

export function CsvImport() {
  const [text, setText] = useState("code,title_en,title_bn,category,price,color,size,stock\nSR-40,Cotton tant saree,তাঁত শাড়ি,saree,1550,blue,,6");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <details className="receipt p-4">
      <summary className="cursor-pointer font-medium">Import CSV</summary>
      <p className="mt-2 text-sm text-muted-foreground">One row per variant. Columns: code,title_en,title_bn,category,price,color,size,stock</p>
      <Textarea aria-label="CSV" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="order-no mt-2 text-xs" />
      <div className="mt-2 flex gap-2">
        <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-input bg-white px-3 text-sm">Choose file<input type="file" accept=".csv,text/csv" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} /></label>
        <Button disabled={pending} onClick={() => start(async () => {
          const r = await importCsvAction(text);
          if (!r.ok) toast.error(r.error); else { toast.success(`Imported ${r.data.variants} variant(s), ${r.data.products} new product(s)`); router.refresh(); }
        })}>Import</Button>
      </div>
    </details>
  );
}

export function PostStudio({ products }: { products: Array<{ id: string; code: string; title_en: string }> }) {
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [lang, setLang] = useState<"bn" | "en" | "banglish">("bn");
  const [post, setPost] = useState<{ postId: string; caption: string; hashtags: string[]; source: string } | null>(null);
  const [caption, setCaption] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const edited = post && caption !== post.caption;
  return (
    <div className="receipt space-y-3 p-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <div className="grid gap-1.5"><Label htmlFor="ps-p">Product</Label>
          <select id="ps-p" value={productId} onChange={(e) => setProductId(e.target.value)} className="h-11 rounded-lg border border-input bg-white px-3">{products.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.title_en}</option>)}</select>
        </div>
        <div className="grid gap-1.5"><Label htmlFor="ps-l">Language</Label>
          <select id="ps-l" value={lang} onChange={(e) => setLang(e.target.value as typeof lang)} className="h-11 rounded-lg border border-input bg-white px-3"><option value="bn">বাংলা</option><option value="en">English</option><option value="banglish">Banglish</option></select>
        </div>
        <Button className="self-end" disabled={pending || !productId} onClick={() => start(async () => {
          const r = await draftPostAction(productId, lang);
          if (!r.ok) return void toast.error(r.error);
          setPost(r.data); setCaption(r.data.caption);
        })}>{pending ? "Writing…" : post ? "Write again" : "Write a post"}</Button>
      </div>
      {post && (
        <div className="space-y-2">
          <div className="flex gap-2">{edited ? <Pill tone="stone">Edited by you</Pill> : <Pill tone={post.source === "llm" ? "amber" : "stone"}>{post.source === "llm" ? "AI draft" : "Sample (AI unavailable)"}</Pill>}</div>
          <Textarea aria-label="Caption" rows={6} value={caption} onChange={(e) => setCaption(e.target.value)} className="font-bangla" />
          <p className="text-sm text-brand">{post.hashtags.join(" ")}</p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={async () => { await navigator.clipboard.writeText(`${caption}\n\n${post.hashtags.join(" ")}`); toast.success("Copied"); }}>Copy</Button>
            <Button disabled={pending} onClick={() => start(async () => { const r = await savePostAction(post.postId, caption, post.hashtags); if (!r.ok) toast.error(r.error); else { toast.success("Saved"); router.refresh(); } })}>Save</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function SettingsForm({ initial }: { initial: { fee_inside_dhaka: number; fee_sub_dhaka: number; fee_outside_dhaka: number; ai_daily_cap: number; tone: string; signoff: string } }) {
  const [s, setS] = useState(initial);
  const [pending, start] = useTransition();
  const num = (k: keyof typeof s) => (e: React.ChangeEvent<HTMLInputElement>) => setS({ ...s, [k]: Number(e.target.value) });
  return (
    <form className="receipt grid gap-3 p-4" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await saveSettingsAction(s); if (!r.ok) toast.error(r.error); else toast.success("Saved"); }); }}>
      <h2 className="font-semibold">Delivery fees (৳)</h2>
      <div className="grid grid-cols-3 gap-2">
        <div className="grid gap-1"><Label htmlFor="f1">Inside Dhaka</Label><Input id="f1" type="number" value={s.fee_inside_dhaka} onChange={num("fee_inside_dhaka")} /></div>
        <div className="grid gap-1"><Label htmlFor="f2">Sub-Dhaka</Label><Input id="f2" type="number" value={s.fee_sub_dhaka} onChange={num("fee_sub_dhaka")} /></div>
        <div className="grid gap-1"><Label htmlFor="f3">Outside</Label><Input id="f3" type="number" value={s.fee_outside_dhaka} onChange={num("fee_outside_dhaka")} /></div>
      </div>
      <div className="grid gap-1"><Label htmlFor="cap">Daily AI limit (calls)</Label><Input id="cap" type="number" value={s.ai_daily_cap} onChange={num("ai_daily_cap")} /></div>
      <h2 className="font-semibold">Brand voice</h2>
      <div className="grid gap-1"><Label htmlFor="tone">Tone</Label><Input id="tone" value={s.tone} onChange={(e) => setS({ ...s, tone: e.target.value })} /></div>
      <div className="grid gap-1"><Label htmlFor="so">Sign-off</Label><Input id="so" value={s.signoff} onChange={(e) => setS({ ...s, signoff: e.target.value })} /></div>
      <Button type="submit" disabled={pending}>Save</Button>
    </form>
  );
}

export function ManualOrderForm({ variants }: { variants: Array<{ id: string; label: string; price: number; available: number }> }) {
  const [f, setF] = useState({ variantId: "", qty: 1, name: "", phone: "", address: "", paymentMode: "cod" as "prepaid" | "cod" | "cod_advance" });
  const [pending, start] = useTransition();
  const router = useRouter();
  const [idem] = useState(() => `manual-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  return (
    <form className="receipt grid max-w-lg gap-3 p-4" onSubmit={(e) => { e.preventDefault(); start(async () => {
      const r = await createManualOrderAction({ items: [{ variantId: f.variantId, qty: f.qty }], name: f.name, phone: f.phone, address: f.address, paymentMode: f.paymentMode, idempotencyKey: idem });
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.data.orderNo); router.push(`/app/orders/${r.data.orderId}`);
    }); }}>
      <div className="grid gap-1"><Label htmlFor="mv">Product</Label>
        <select id="mv" required value={f.variantId} onChange={(e) => setF({ ...f, variantId: e.target.value })} className="h-11 rounded-lg border border-input bg-white px-3"><option value="">—</option>{variants.map((v) => <option key={v.id} value={v.id} disabled={v.available <= 0}>{v.label} · {formatTaka(v.price)} · {v.available} left</option>)}</select>
      </div>
      <div className="grid gap-1"><Label htmlFor="mq">Qty</Label><Input id="mq" type="number" min={1} value={f.qty} onChange={(e) => setF({ ...f, qty: Number(e.target.value) || 1 })} /></div>
      <div className="grid gap-1"><Label htmlFor="mn">Customer name</Label><Input id="mn" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
      <div className="grid gap-1"><Label htmlFor="mp">Phone</Label><Input id="mp" required inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="01XXXXXXXXX" /></div>
      <div className="grid gap-1"><Label htmlFor="ma">Address</Label><Input id="ma" required value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="House, road, area, district" /></div>
      <div className="grid gap-1"><Label htmlFor="mm">Payment</Label>
        <select id="mm" value={f.paymentMode} onChange={(e) => setF({ ...f, paymentMode: e.target.value as typeof f.paymentMode })} className="h-11 rounded-lg border border-input bg-white px-3"><option value="cod">Cash on delivery</option><option value="prepaid">Prepaid (bKash/Nagad)</option><option value="cod_advance">COD + delivery advance</option></select>
      </div>
      <Button type="submit" size="lg" disabled={pending}>Create order</Button>
    </form>
  );
}

export function StartLive() {
  const [title, setTitle] = useState("Friday saree live");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await startLiveAction(title); if (!r.ok) toast.error(r.error); else router.refresh(); }); }}>
      <Input aria-label="Live title" value={title} onChange={(e) => setTitle(e.target.value)} className="max-w-xs" />
      <Button type="submit" disabled={pending}>Start live session</Button>
    </form>
  );
}

export function ResellerOrderForm({ product }: { product: { id: string; code: string; reseller_price: number; variants: Array<{ id: string; label: string; available: number }> } }) {
  const [f, setF] = useState({ variantId: product.variants[0]?.id ?? "", qty: 1, name: "", phone: "", address: "" });
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-sm font-medium text-brand">Order for a customer</summary>
      <form className="mt-2 grid gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => {
        const r = await resellerOrderAction({ productId: product.id, ...f });
        if (!r.ok) toast.error(r.error); else { toast.success(r.data.orderNo); router.refresh(); }
      }); }}>
        <select aria-label="Variant" value={f.variantId} onChange={(e) => setF({ ...f, variantId: e.target.value })} className="h-11 rounded-lg border border-input bg-white px-3">{product.variants.map((v) => <option key={v.id} value={v.id} disabled={v.available <= 0}>{v.label} · {v.available} left</option>)}</select>
        <Input aria-label="Customer name" placeholder="Customer name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <Input aria-label="Phone" placeholder="01XXXXXXXXX" required value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        <Input aria-label="Address" placeholder="Address" required value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
        <Button type="submit" disabled={pending}>Place COD order</Button>
      </form>
    </details>
  );
}
