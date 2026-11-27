"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, Check, ChevronRight, FastForward, Megaphone, Play, RotateCcw, Send, ShieldAlert, Truck } from "lucide-react";
import { toast } from "sonner";
import { bookShipmentAction, draftPostAction, fastForwardAction, orderSnapshotAction } from "@/app/app/actions";
import { Logo, Pill, StatusBadge } from "@/components/jhuri/brand";
import { LangToggle } from "@/components/jhuri/client-bits";
import { ExtractionPanel, type CreatedOrder, type ExtractionControls, type VariantOption } from "@/components/jhuri/extraction-panel";
import { OrderView } from "@/components/jhuri/order-view";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { PublicOrder } from "@/lib/public-order";
import { DEMO_SCRIPT } from "@/lib/seed/script";
import { formatDhaka, formatTaka } from "@/lib/domain/text";

type Msg = { id: string; direction: string; body: string; created_at: string };
type Snapshot = { order_no: string; status: string; total: number; public_token: string; events: Array<{ kind: string; label: string; actor_type: string; created_at: string }>; shipment: { courier: string; tracking_no: string; status: string } | null; suggestion: { courier: string; reason: string } | null };
type OrderApi = { uploadUrl: (u: string) => Promise<{ status: string }>; typeTrx: (t: string) => Promise<{ status: string }>; refresh: () => Promise<void> };

async function api<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ ok: false, error: "Network error" }));
  if (!r.ok || !j.ok) throw new Error(j.error ?? "Request failed");
  return j.data as T;
}

export function DemoClient({ demoOn, variants, sr12ProductId }: { demoOn: boolean; variants: VariantOption[]; sr12ProductId: string | null }) {
  const t = useTranslations("demo");
  const ts = useTranslations("status");
  const [conv, setConv] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState(DEMO_SCRIPT.message);
  const [order, setOrder] = useState<CreatedOrder | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [phoneOrder, setPhoneOrder] = useState<PublicOrder | null>(null);
  const [post, setPost] = useState<{ caption: string; hashtags: string[]; source: string } | null>(null);
  const [aiOff, setAiOff] = useState(false);
  const [busy, start] = useTransition();
  const [ready, setReady] = useState(false);
  const extract = useRef<ExtractionControls | null>(null);
  const orderApi = useRef<OrderApi | null>(null);
  const [extracted, setExtracted] = useState(false);
  const [mismatch, setMismatch] = useState<{ token: string; result?: string } | null>(null);

  const boot = useCallback(async () => {
    setReady(false);
    setOrder(null); setSnap(null); setPhoneOrder(null); setPost(null); setMsgs([]); setExtracted(false); setMismatch(null); setDraft(DEMO_SCRIPT.message);
    await api("/api/demo/session", { who: "rina" });
    const s = await api<{ conversationId: string }>("/api/demo/start", {});
    await api("/api/demo/ai", { off: aiOff });
    setConv(s.conversationId);
    setReady(true);
  }, [aiOff]);

  useEffect(() => {
    if (!demoOn) return;
    boot().catch((e) => toast.error(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoOn]);

  const poll = useCallback(async () => {
    if (!conv) return;
    const d = await api<{ messages: Msg[]; order: { id: string } | null }>(`/api/demo/conversation/${conv}`);
    setMsgs(d.messages);
    if (d.order) {
      const r = await orderSnapshotAction(d.order.id);
      if (r.ok) setSnap(r.data as unknown as Snapshot);
    }
  }, [conv]);

  useEffect(() => {
    if (!conv) return;
    poll();
    const id = setInterval(() => poll().catch(() => undefined), 2500);
    return () => clearInterval(id);
  }, [conv, poll]);

  const lastIn = [...msgs].reverse().find((m) => m.direction === "in");
  const linkToken = snap?.public_token ?? order?.token ?? null;

  // ---------------- steps ----------------
  const sendCustomer = async (body = draft) => {
    if (!conv) return;
    await api("/api/demo/customer-message", { conversationId: conv, body });
    setDraft("");
    await poll();
  };
  const openLink = async () => {
    if (!linkToken) return;
    setPhoneOrder(await api<PublicOrder>(`/api/public/orders/${linkToken}`));
  };
  const pay = async () => {
    if (!phoneOrder) await openLink();
    await new Promise((r) => setTimeout(r, 300));
    const a = orderApi.current;
    if (!a) return;
    const r = await a.uploadUrl(DEMO_SCRIPT.screenshot);
    if (r.status === "type_trx") {
      toast.info("Screenshot could not be read (AI off) — typing the TrxID instead");
      await a.typeTrx(DEMO_SCRIPT.trxId);
    }
    await poll();
  };
  const book = async () => {
    if (!order) return;
    const r = await bookShipmentAction(order.orderId, snap?.suggestion?.courier);
    if (!r.ok) throw new Error(r.error);
    await poll();
    await orderApi.current?.refresh();
  };
  const ff = async () => {
    const r = await fastForwardAction(48);
    if (!r.ok) throw new Error(r.error);
    await poll();
    await orderApi.current?.refresh();
  };
  const writePost = async () => {
    if (!sr12ProductId) return;
    const r = await draftPostAction(sr12ProductId, "bn");
    if (!r.ok) throw new Error(r.error);
    setPost(r.data);
  };

  const status = snap?.status ?? order?.status;
  const steps = [
    { key: "step1", done: !!lastIn },
    { key: "step2", done: !!order },
    { key: "step3", done: msgs.some((m) => m.direction === "out" && m.body.includes("/o/")) },
    { key: "step4", done: !!status && !["draft", "awaiting_payment"].includes(status) },
    { key: "step5", done: !!snap?.shipment },
    { key: "step6", done: status === "delivered" },
    { key: "step7", done: !!post },
  ];
  const current = steps.findIndex((s) => !s.done);

  const runNext = () => start(async () => {
    try {
      if (current === 0) await sendCustomer(draft || DEMO_SCRIPT.message);
      else if (current === 1) {
        if (!extracted) { await extract.current?.extract(); setExtracted(true); }
        else await extract.current?.create();
      } else if (current === 2) await poll();
      else if (current === 3) await pay();
      else if (current === 4) await book();
      else if (current === 5) await ff();
      else if (current === 6) await writePost();
    } catch (e) { toast.error((e as Error).message); }
  });

  if (!demoOn) {
    return <main id="main" className="mx-auto max-w-lg p-6"><Logo /><p className="mt-6">The demo is switched off on this deployment (DEMO_MODE is not true).</p></main>;
  }

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-border bg-paper">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2">
          <div className="flex items-center gap-3"><Logo /><Pill tone="amber">{t("title")}</Pill></div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={aiOff} disabled={!ready} onCheckedChange={async (v: boolean) => { setAiOff(v); await api("/api/demo/ai", { off: v }); toast.info(v ? "LLM providers off — rule-based fallbacks only" : "LLM providers on"); }} />
              {t("aiOff")}
            </label>
            <LangToggle />
            <Link href="/app" className="text-sm underline">Open full app</Link>
          </div>
        </div>
        <ol className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2" aria-label="Demo steps">
          {steps.map((s, i) => (
            <li key={s.key} aria-current={i === current ? "step" : undefined}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${s.done ? "border-st-emerald bg-st-emerald-bg text-st-emerald" : i === current ? "border-brand bg-brand text-white" : "border-border bg-white text-muted-foreground"}`}>
              {s.done ? <Check className="size-3.5" aria-hidden /> : <span className="num">{i + 1}</span>} {t(s.key)}
            </li>
          ))}
        </ol>
        <div className="mx-auto flex max-w-7xl flex-wrap gap-2 px-4 pb-3">
          <Button onClick={runNext} disabled={busy || !ready || current === -1}><Play aria-hidden /> {current === -1 ? "Done" : `${t("next")} · ${t(steps[current].key)}`}</Button>
          <Button variant="outline" onClick={() => start(async () => { try { await boot(); } catch (e) { toast.error((e as Error).message); } })} disabled={busy}><RotateCcw aria-hidden /> {t("restart")}</Button>
          <Button variant="outline" disabled={busy || !ready} onClick={() => start(async () => {
            try {
              const m = await api<{ token: string }>("/api/demo/mismatch", {});
              setMismatch({ token: m.token });
              const fd = new FormData();
              fd.append("file", await (await fetch(DEMO_SCRIPT.mismatch.screenshot)).blob(), "mismatch.png");
              const r = await fetch(`/api/public/orders/${m.token}/screenshot`, { method: "POST", body: fd }).then((x) => x.json());
              let status = r.data?.status;
              if (status === "type_trx") status = (await api<{ status: string }>(`/api/public/orders/${m.token}/trx`, { trxId: DEMO_SCRIPT.mismatch.trxId })).status;
              setMismatch({ token: m.token, result: status });
              toast.info(status === "mismatch" ? "৳1,500 received for ৳1,780 → sent to Approvals" : `Result: ${status}`);
            } catch (e) { toast.error((e as Error).message); }
          })}><ShieldAlert aria-hidden /> {t("mismatchCase")}</Button>
        </div>
      </header>

      <main id="main" className="mx-auto grid max-w-7xl gap-6 px-4 py-5 lg:grid-cols-[380px_1fr]">
        {/* customer's phone */}
        <section aria-label={t("customerPhone")} className="mx-auto w-full max-w-[380px]">
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">{t("customerPhone")} · WhatsApp</h2>
          <div className="overflow-hidden rounded-[2rem] border-[10px] border-ink bg-[#efeae2] shadow-sm">
            <div className="flex items-center gap-2 bg-[#1f3d2b] px-4 py-3 text-white">
              {phoneOrder ? <button aria-label="Back to chat" onClick={() => setPhoneOrder(null)} className="-ml-1 rounded p-1"><ArrowLeft className="size-5" /></button> : null}
              <div className="text-sm font-medium">{phoneOrder ? "jhuri.app/o/…" : "Rina's Saree Ghor"}</div>
            </div>
            <div className="h-[560px] overflow-y-auto p-3">
              {phoneOrder ? (
                <div className="rounded-lg bg-paper p-2">
                  <OrderView key={phoneOrder.token} initial={phoneOrder} compact onChange={setPhoneOrder} demoRef={(a) => { orderApi.current = a; }} />
                </div>
              ) : (
                <ol className="space-y-2">
                  {msgs.length === 0 && <li className="mx-auto w-fit rounded-md bg-white/80 px-3 py-1 text-xs text-muted-foreground">{ready ? "New chat" : "Starting demo…"}</li>}
                  {msgs.map((m) => {
                    const link = m.body.match(/https?:\/\/\S+\/o\/[0-9a-f-]{36}/)?.[0];
                    return (
                      <li key={m.id} className={`flex ${m.direction === "in" ? "justify-end" : ""}`}>
                        <div className={`max-w-[85%] rounded-lg px-3 py-1.5 text-[15px] shadow-sm ${m.direction === "in" ? "bg-[#d9fdd3]" : "bg-white"}`}>
                          <p className="font-bangla whitespace-pre-wrap break-words">{link ? m.body.replace(link, "") : m.body}</p>
                          {link && <button onClick={() => start(async () => { try { await openLink(); } catch (e) { toast.error((e as Error).message); } })} className="mt-1 w-full rounded border border-border bg-paper px-2 py-1.5 text-left text-sm font-medium text-brand underline">Open order link</button>}
                          <p className="mt-0.5 text-right text-[10px] text-muted-foreground">{formatDhaka(m.created_at, { day: undefined, month: undefined })}</p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
            {!phoneOrder && (
              <form className="flex gap-2 bg-[#f0f2f5] p-2" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) start(async () => { try { await sendCustomer(); } catch (err) { toast.error((err as Error).message); } }); }}>
                <label htmlFor="demo-msg" className="sr-only">{t("typeMessage")}</label>
                <textarea id="demo-msg" rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t("typeMessage")} className="font-bangla min-h-11 flex-1 resize-none rounded-lg border-0 bg-white px-3 py-2 text-sm" />
                <Button type="submit" size="icon" aria-label="Send" disabled={busy || !ready || !draft.trim()}><Send /></Button>
              </form>
            )}
          </div>
        </section>

        {/* seller's app */}
        <section aria-label={t("sellerApp")} className="min-w-0 space-y-4">
          <h2 className="text-sm font-medium text-muted-foreground">{t("sellerApp")}</h2>
          {!lastIn ? (
            <div className="receipt p-6 text-muted-foreground">Waiting for the customer&apos;s message… Press <strong>Run next step</strong> or send it from the phone.</div>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              <div className="space-y-3">
                <div className="receipt p-4">
                  <p className="text-xs text-muted-foreground">WhatsApp · {DEMO_SCRIPT.customerHandle}</p>
                  <p className="font-bangla mt-1">{lastIn.body}</p>
                </div>
                <ExtractionPanel key={lastIn.id} messageId={lastIn.id} conversationId={conv!} variants={variants}
                  controlsRef={(c) => { extract.current = { extract: async () => { const r = await c.extract(); setExtracted(true); return r; }, create: c.create }; }}
                  onCreated={(o) => { setOrder(o); poll(); }} />
              </div>
              <div className="space-y-3">
                {snap && (
                  <div className="receipt p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="order-no font-semibold">{snap.order_no}</span>
                      <StatusBadge status={snap.status} label={ts(snap.status)} />
                    </div>
                    <p className="num mt-1 text-sm">{formatTaka(snap.total)}</p>
                    {snap.suggestion && ["confirmed", "packed"].includes(snap.status) && (
                      <div className="mt-3 space-y-2 rounded-md bg-muted p-3">
                        <p className="text-sm">{snap.suggestion.reason}</p>
                        <Button className="w-full" disabled={busy} onClick={() => start(async () => { try { await book(); } catch (e) { toast.error((e as Error).message); } })}>
                          <Truck aria-hidden /> Book {snap.suggestion.courier[0].toUpperCase() + snap.suggestion.courier.slice(1)}
                        </Button>
                      </div>
                    )}
                    {snap.shipment && <p className="mt-2 text-sm capitalize">{snap.shipment.courier} · <span className="order-no">{snap.shipment.tracking_no}</span> · {ts(snap.shipment.status)}</p>}
                    {snap.status === "shipped" && (
                      <Button variant="outline" className="mt-2 w-full" disabled={busy} onClick={() => start(async () => { try { await ff(); } catch (e) { toast.error((e as Error).message); } })}><FastForward aria-hidden /> Fast-forward 48 hours</Button>
                    )}
                    <div className="receipt-divider my-3" />
                    <ol className="space-y-1.5 text-sm">
                      {snap.events.map((e, i) => (
                        <li key={i} className="flex gap-2"><ChevronRight className="mt-1 size-3.5 shrink-0 text-muted-foreground" aria-hidden /><span>{e.label} <span className="text-xs text-muted-foreground">· {e.actor_type === "agent" ? "AI" : e.actor_type}</span></span></li>
                      ))}
                    </ol>
                  </div>
                )}
                {(status === "delivered" || post) && (
                  <div className="receipt space-y-2 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="flex items-center gap-2 font-semibold"><Megaphone className="size-4" aria-hidden /> Post Studio · SR-12</h3>
                      {post && <Pill tone={post.source === "llm" ? "amber" : "stone"}>{post.source === "llm" ? "AI draft" : "Sample (AI unavailable)"}</Pill>}
                    </div>
                    {post ? (
                      <>
                        <p className="font-bangla whitespace-pre-wrap">{post.caption}</p>
                        <p className="text-sm text-brand">{post.hashtags.join(" ")}</p>
                      </>
                    ) : (
                      <Button variant="outline" disabled={busy} onClick={() => start(async () => { try { await writePost(); } catch (e) { toast.error((e as Error).message); } })}>Write a Bangla post</Button>
                    )}
                  </div>
                )}
                {mismatch && (
                  <div className="receipt p-4 text-sm">
                    <h3 className="font-semibold">Case 2 · amount mismatch</h3>
                    <p className="text-muted-foreground">Customer paid ৳1,500 for a ৳1,780 order. Result: <strong>{mismatch.result ?? "…"}</strong>. The order stays unpaid and waits in <Link href="/app/approvals" className="underline">Approvals</Link>.</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
