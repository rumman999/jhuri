"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { groupLakh } from "@/lib/domain/text";
import { cn } from "@/lib/utils";

export function SalesChart({ d7, d30, labels }: { d7: Array<{ date: string; total: number }>; d30: Array<{ date: string; total: number }>; labels: { days7: string; days30: string; sales: string } }) {
  const [range, setRange] = useState<7 | 30>(7);
  const data = (range === 7 ? d7 : d30).map((d) => ({ ...d, label: d.date.slice(8) + "/" + d.date.slice(5, 7) }));
  const sum = data.reduce((s, d) => s + d.total, 0);
  return (
    <div className="receipt p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">{labels.sales}</h2>
          <p className="num text-2xl font-semibold">৳{groupLakh(sum)}</p>
        </div>
        <div role="tablist" aria-label={labels.sales} className="inline-flex rounded-md border border-border bg-muted p-0.5">
          {([7, 30] as const).map((r) => (
            <button
              key={r}
              role="tab"
              aria-selected={range === r}
              onClick={() => setRange(r)}
              className={cn("min-h-9 rounded px-3 text-sm", range === r ? "bg-white font-medium shadow-sm" : "text-muted-foreground")}
            >
              {r === 7 ? labels.days7 : labels.days30}
            </button>
          ))}
        </div>
      </div>
      <div className="h-48" aria-label={`${labels.sales}: ৳${groupLakh(sum)}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ left: -12, right: 4, top: 4 }}>
            <CartesianGrid vertical={false} stroke="#e5ded2" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} interval={range === 7 ? 0 : 4} />
            <YAxis tickLine={false} axisLine={false} fontSize={11} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
            <Tooltip formatter={(v) => [`৳${groupLakh(Number(v))}`, labels.sales]} labelFormatter={(l) => String(l)} cursor={{ fill: "#f3efe8" }} />
            <Bar isAnimationActive={false} dataKey="total" fill="#14532D" radius={[3, 3, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
