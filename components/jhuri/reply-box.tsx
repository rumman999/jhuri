"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Send, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { sendReplyAction, suggestReplyAction } from "@/app/app/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Pill } from "./brand";

export function ReplyBox({ conversationId, windowOpen, channel }: { conversationId: string; windowOpen: boolean; channel: string }) {
  const t = useTranslations("inbox");
  const tc = useTranslations("common");
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<{ original: string; sources: Array<{ slug: string; title: string }>; source: string } | null>(null);
  const [pending, start] = useTransition();
  const isAiDraft = !!draft && text === draft.original; // label stays until a human edits
  const blocked = !windowOpen;
  return (
    <div className="receipt space-y-2 p-3">
      {draft && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {isAiDraft ? <Pill tone="amber">{draft.source === "llm" ? tc("aiDraft") : "Template (AI unavailable)"}</Pill> : <Pill tone="stone">Edited by you</Pill>}
          {draft.sources.length > 0 && <span className="text-muted-foreground">{t("sources")}: {draft.sources.map((s) => s.title).join(", ")}</span>}
        </div>
      )}
      <Textarea aria-label={t("replyPlaceholder")} placeholder={blocked ? (channel === "whatsapp" ? t("windowClosedWa") : t("windowClosedMs")) : t("replyPlaceholder")} value={text} onChange={(e) => setText(e.target.value)} rows={3} disabled={blocked} />
      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="outline" disabled={pending || blocked} onClick={() => start(async () => {
          const r = await suggestReplyAction(conversationId);
          if (!r.ok) return void toast.error(r.error);
          setText(r.data.reply);
          setDraft({ original: r.data.reply, sources: r.data.sources, source: r.data.source });
        })}>
          <Sparkles aria-hidden /> {t("suggestReply")}
        </Button>
        <Button disabled={pending || blocked || !text.trim()} onClick={() => start(async () => {
          const r = await sendReplyAction(conversationId, text, isAiDraft);
          if (!r.ok) return void toast.error(r.error);
          if (r.data.status !== "sent") toast.warning(t("windowClosed"));
          setText(""); setDraft(null);
        })}>
          <Send aria-hidden /> {t("send")}
        </Button>
      </div>
    </div>
  );
}
