"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { BasketMark } from "./brand";

export interface Slide {
  kicker?: string;
  title: string;
  body?: string[];
  stats?: Array<{ value: string; label: string; note?: string }>;
  footnote?: string;
}

/** Shared deck: arrow keys, swipe, and a slide counter. */
export function Slides({ slides, name }: { slides: Slide[]; name: string }) {
  const [i, setI] = useState(0);
  const go = useCallback((d: number) => setI((x) => Math.min(slides.length - 1, Math.max(0, x + d))), [slides.length]);
  const touch = useRef<number | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (["ArrowRight", "PageDown", " "].includes(e.key)) { e.preventDefault(); go(1); }
      if (["ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); go(-1); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [go]);
  const s = slides[i];
  return (
    <div lang="en" className="flex min-h-dvh flex-col bg-paper"
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => { if (touch.current == null) return; const dx = e.changedTouches[0].clientX - touch.current; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); touch.current = null; }}>
      <header className="flex items-center justify-between px-5 py-3 text-sm">
        <Link href="/" className="flex items-center gap-2 font-semibold text-brand"><BasketMark className="size-6" /> Jhuri · {name}</Link>
        <span className="num text-muted-foreground" aria-live="polite">{i + 1} / {slides.length}</span>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-6 py-6" aria-roledescription="slide" aria-label={`${i + 1} of ${slides.length}: ${s.title}`}>
        {s.kicker && <p className="text-sm font-semibold uppercase tracking-wide text-marigold">{s.kicker}</p>}
        <h1 className="mt-2 text-3xl font-semibold leading-tight md:text-5xl">{s.title}</h1>
        {s.body && <ul className="mt-6 space-y-3 text-lg md:text-xl">{s.body.map((b) => <li key={b} className="flex gap-3"><span className="mt-3 h-0.5 w-4 shrink-0 bg-brand" aria-hidden />{b}</li>)}</ul>}
        {s.stats && (
          <dl className="mt-8 grid gap-4 sm:grid-cols-3">
            {s.stats.map((x) => <div key={x.label} className="receipt p-4"><dt className="text-sm text-muted-foreground">{x.label}</dt><dd className="num text-3xl font-semibold">{x.value}</dd>{x.note && <dd className="mt-1 text-xs text-muted-foreground">{x.note}</dd>}</div>)}
          </dl>
        )}
        {s.footnote && <p className="mt-8 text-sm text-muted-foreground">{s.footnote}</p>}
      </main>
      <footer className="flex items-center justify-between px-5 py-4">
        <button onClick={() => go(-1)} disabled={i === 0} className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border bg-white px-4 disabled:opacity-40" aria-label="Previous slide"><ChevronLeft className="size-4" /> Prev</button>
        <div className="flex gap-1.5" aria-hidden>{slides.map((_, j) => <span key={j} className={`h-1.5 rounded-full ${j === i ? "w-6 bg-brand" : "w-1.5 bg-input"}`} />)}</div>
        <button onClick={() => go(1)} disabled={i === slides.length - 1} className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-brand px-4 text-white disabled:opacity-40" aria-label="Next slide">Next <ChevronRight className="size-4" /></button>
      </footer>
    </div>
  );
}
