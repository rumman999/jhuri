import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MessageCircle, MessageSquareText, MessagesSquare } from "lucide-react";
import { EmptyState, PageHeader, Pill } from "@/components/jhuri/brand";
import { requireSeller, withShop } from "@/lib/context";
import { windowState, type Channel } from "@/lib/domain/decisions";
import { formatDhaka } from "@/lib/domain/text";
import { listConversations } from "@/lib/queries";
import { runtime } from "@/lib/services/core";

const CHANNEL_ICON = { facebook_comment: MessageSquareText, messenger: MessageCircle, whatsapp: MessagesSquare } as const;

export default async function InboxPage() {
  const ctx = await requireSeller(["owner", "staff"]);
  const t = await getTranslations("inbox");
  const { rows, now } = await withShop(ctx, async (tx) => ({ rows: await listConversations(tx, ctx.shop.id), now: (await runtime(tx, ctx.shop.id)).now }));
  return (
    <div>
      <PageHeader title={t("title")} />
      {rows.length === 0 ? <EmptyState text={t("empty")} /> : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-white">
          {rows.map((c) => {
            const Icon = CHANNEL_ICON[c.channel as Channel];
            const w = windowState(c.channel as Channel, c.last_customer_msg_at ? new Date(c.last_customer_msg_at) : null, now);
            return (
              <li key={c.id}>
                <Link href={`/app/inbox/${c.id}`} className="flex min-h-16 gap-3 px-4 py-3 hover:bg-muted">
                  <Icon className="mt-1 size-5 shrink-0 text-muted-foreground" aria-label={t(`channel_${c.channel}`)} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{c.handle || "Customer"}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{c.last_customer_msg_at ? formatDhaka(c.last_customer_msg_at) : ""}</span>
                    </div>
                    <p className="truncate text-sm text-muted-foreground">{c.last_dir === "out" ? "↪ " : ""}{c.last_body}</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {c.intent === "order" && !c.has_order && <Pill tone="amber">order intent</Pill>}
                      {c.has_order && <Pill tone="teal">order created</Pill>}
                      {c.channel !== "facebook_comment" && <Pill tone={w.open ? "emerald" : "stone"}>{w.open ? t("windowOpen", { hours: w.hoursLeft }) : t("windowClosed")}</Pill>}
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
