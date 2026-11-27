import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Pill } from "@/components/jhuri/brand";
import { ExtractionPanel } from "@/components/jhuri/extraction-panel";
import { ReplyBox } from "@/components/jhuri/reply-box";
import { requireSeller, withShop } from "@/lib/context";
import { windowState, type Channel } from "@/lib/domain/decisions";
import { formatDhaka } from "@/lib/domain/text";
import { variantOptions } from "@/lib/queries";
import { runtime } from "@/lib/services/core";

export default async function ThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requireSeller(["owner", "staff"]);
  const t = await getTranslations("inbox");
  const data = await withShop(ctx, async (tx) => {
    const [c] = await tx.query<{ id: string; channel: Channel; handle: string; last_customer_msg_at: Date | null; summary: string | null }>(
      "select id, channel, handle, last_customer_msg_at, summary from conversations where id=$1 and shop_id=$2", [id, ctx.shop.id]);
    if (!c) return null;
    const msgs = await tx.query<{ id: string; direction: string; body: string; created_at: Date; ai_draft: boolean; intent: string | null }>(
      "select id, direction, body, created_at, ai_draft, intent from messages where conversation_id=$1 order by created_at", [id]);
    const orders = await tx.query<{ id: string; order_no: string; status: string }>("select id, order_no, status from orders where conversation_id=$1 order by created_at desc", [id]);
    return { c, msgs, orders, variants: await variantOptions(tx, ctx.shop.id), now: (await runtime(tx, ctx.shop.id)).now };
  });
  if (!data) notFound();
  const { c, msgs, orders, variants, now } = data;
  const w = windowState(c.channel, c.last_customer_msg_at ? new Date(c.last_customer_msg_at) : null, now);
  const lastIn = [...msgs].reverse().find((m) => m.direction === "in");
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/app/inbox" className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-muted" aria-label="Back"><ArrowLeft className="size-5" /></Link>
          <h1 className="text-xl font-semibold">{c.handle || "Customer"}</h1>
          <Pill tone="stone">{t(`channel_${c.channel}`)}</Pill>
          {c.channel !== "facebook_comment" && <Pill tone={w.open ? "emerald" : "stone"}>{w.open ? t("windowOpen", { hours: w.hoursLeft }) : c.channel === "whatsapp" ? t("windowClosedWa") : t("windowClosedMs")}</Pill>}
        </div>
        {orders.length > 0 && (
          <div className="flex flex-wrap gap-2 text-sm">
            {orders.map((o) => <Link key={o.id} href={`/app/orders/${o.id}`} className="order-no rounded-md border border-border bg-white px-2 py-1 hover:border-brand">{o.order_no}</Link>)}
          </div>
        )}
        <ol className="space-y-2" aria-label="Messages">
          {msgs.map((m) => (
            <li key={m.id} className={`flex ${m.direction === "out" ? "justify-end" : ""}`}>
              <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 ${m.direction === "out" ? "rounded-br-sm bg-brand-soft" : "rounded-bl-sm border border-border bg-white"}`}>
                <p className="font-bangla whitespace-pre-wrap break-words">{m.body}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{formatDhaka(m.created_at)}{m.ai_draft ? " · AI draft sent by seller" : ""}</p>
              </div>
            </li>
          ))}
        </ol>
        <ReplyBox conversationId={c.id} windowOpen={c.channel === "facebook_comment" || w.open} channel={c.channel} />
      </div>
      <aside className="space-y-3">
        {lastIn && <ExtractionPanel key={lastIn.id} messageId={lastIn.id} conversationId={c.id} variants={variants} />}
      </aside>
    </div>
  );
}
