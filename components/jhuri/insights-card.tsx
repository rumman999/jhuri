"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Lightbulb } from "lucide-react";
import { toast } from "sonner";
import { explainDayAction } from "@/app/app/actions";
import { Button } from "@/components/ui/button";
import { Pill } from "./brand";

export function InsightsCard({ title, cta }: { title: string; cta: string }) {
  const t = useTranslations("common");
  const [pending, start] = useTransition();
  const [data, setData] = useState<{ summary: string; actions: string[]; source: string } | null>(null);
  return (
    <div className="receipt p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {data && <Pill tone={data.source === "llm" ? "amber" : "stone"}>{data.source === "llm" ? t("aiDraft") : "Template (AI unavailable)"}</Pill>}
      </div>
      {data ? (
        <div className="space-y-2 font-bangla">
          <p>{data.summary}</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {data.actions.map((a) => <li key={a}>{a}</li>)}
          </ol>
        </div>
      ) : (
        <Button
          variant="outline"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await explainDayAction();
              if (r.ok) setData(r.data);
              else toast.error(r.error);
            })
          }
        >
          <Lightbulb aria-hidden /> {pending ? t("loading") : cta}
        </Button>
      )}
    </div>
  );
}
