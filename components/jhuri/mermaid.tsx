"use client";

import { useEffect, useId, useRef, useState } from "react";

/** Client-only Mermaid render; the source stays visible as a fallback. */
export function Mermaid({ chart, title }: { chart: string; title: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId().replace(/:/g, "");
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const m = (await import("mermaid")).default;
        m.initialize({ startOnLoad: false, theme: "base", securityLevel: "strict", fontFamily: "Inter, sans-serif",
          themeVariables: { primaryColor: "#E7EFE9", primaryBorderColor: "#14532D", primaryTextColor: "#1C1917", lineColor: "#57534E", secondaryColor: "#FBF0D6", tertiaryColor: "#FFFFFF", fontSize: "14px" } });
        const { svg } = await m.render(`m${id}`, chart);
        if (alive && ref.current) ref.current.innerHTML = svg;
      } catch (e) {
        if (alive) setErr((e as Error).message);
      }
    })();
    return () => { alive = false; };
  }, [chart, id]);
  return (
    <figure className="receipt overflow-x-auto p-4">
      <figcaption className="mb-2 font-semibold">{title}</figcaption>
      <div ref={ref} role="img" aria-label={title} className="flex min-h-24 justify-center [&_svg]:max-w-full" />
      {err && <p className="text-sm text-destructive">Diagram failed to render: {err}</p>}
      <details className="mt-2 text-xs text-muted-foreground"><summary className="cursor-pointer">Diagram source</summary><pre className="mt-1 overflow-x-auto whitespace-pre">{chart}</pre></details>
    </figure>
  );
}
