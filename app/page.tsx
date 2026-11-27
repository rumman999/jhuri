import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowRight, CreditCard, MessageSquareText, ShieldCheck, Truck } from "lucide-react";
import { BasketMark } from "@/components/jhuri/brand";
import { LangToggle } from "@/components/jhuri/client-bits";
import { PublicFooter, PublicHeader } from "@/components/jhuri/public-shell";

export default async function Landing() {
  const t = await getTranslations("landing");
  const steps = [
    { icon: MessageSquareText, en: "Reads the chat", bn: "চ্যাট পড়ে", body: "“apu SR-12 lal ta 1ta nibo…” becomes product, colour, quantity, name, phone and district — each checked by code." },
    { icon: CreditCard, en: "Matches the payment", bn: "পেমেন্ট মেলায়", body: "Customers send a bKash or Nagad TrxID or screenshot on a private link. Exact matches confirm the order; anything else waits for you." },
    { icon: Truck, en: "Books the courier", bn: "কুরিয়ার বুক করে", body: "Pathao, Steadfast or RedX suggested by zone, fee and your past delivery rate. Tracking reaches the customer automatically." },
    { icon: ShieldCheck, en: "You stay in control", bn: "সিদ্ধান্ত আপনার", body: "Money, stock and risk are decided by rules you can read. Mismatches, refunds and big orders always come to you." },
  ];
  return (
    <div className="flex min-h-dvh flex-col">
      <PublicHeader />
      <main id="main" className="flex-1">
        <section className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-12 md:grid-cols-[1.2fr_1fr] md:py-16">
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <span className="font-bangla text-sm font-medium text-brand">ঝুড়ি · Jhuri</span>
              <LangToggle />
            </div>
            <h1 className="text-4xl font-semibold leading-tight md:text-5xl">{t("headline")}</h1>
            <p className="max-w-xl text-lg text-muted-foreground">{t("sub")}</p>
            <div className="flex flex-wrap gap-3">
              <Link href="/demo-user" className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-brand px-5 font-medium text-white hover:bg-brand/90">
                {t("tryDemo")} <ArrowRight className="size-4" aria-hidden />
              </Link>
              <Link href="/app" className="inline-flex min-h-12 items-center rounded-lg border border-input bg-white px-5 font-medium hover:bg-muted">{t("openApp")}</Link>
              <Link href="/admin" className="inline-flex min-h-12 items-center rounded-lg px-3 font-medium underline-offset-4 hover:underline">{t("admin")}</Link>
            </div>
          </div>
          <div className="receipt mx-auto w-full max-w-sm p-5" aria-label="Example order receipt">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-semibold text-brand"><BasketMark className="size-6" /> Rina&apos;s Saree Ghor</span>
              <span className="order-no text-sm">JH-2611-0042</span>
            </div>
            <div className="receipt-divider my-3" />
            <dl className="num grid grid-cols-[1fr_auto] gap-y-1 text-sm">
              <dt>SR-12 Jamdani-style · red ×1</dt><dd>৳1,850</dd>
              <dt className="text-muted-foreground">Delivery · inside Dhaka</dt><dd className="text-muted-foreground">৳70</dd>
            </dl>
            <div className="receipt-divider my-3" />
            <div className="num flex justify-between font-semibold"><span>Total</span><span>৳1,920</span></div>
            <ul className="mt-4 space-y-1.5 text-sm">
              <li className="flex items-center gap-2"><span className="inline-block size-2 rounded-full bg-st-emerald" aria-hidden /> bKash CK72HZ9QW4 matched — automatic</li>
              <li className="flex items-center gap-2"><span className="inline-block size-2 rounded-full bg-st-blue" aria-hidden /> Steadfast SF4821937 · in transit</li>
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">Illustration of the demo flow.</p>
          </div>
        </section>
        <section className="border-y border-border bg-white">
          <div className="mx-auto grid max-w-6xl gap-4 px-4 py-10 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ icon: Icon, en, bn, body }) => (
              <div key={en} className="space-y-2">
                <Icon className="size-6 text-brand" aria-hidden />
                <h2 className="font-semibold">{en} <span className="font-bangla font-normal text-muted-foreground">· {bn}</span></h2>
                <p className="text-sm text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
        </section>
        <section className="mx-auto max-w-6xl px-4 py-10">
          <h2 className="text-2xl font-semibold">Built for Rina</h2>
          <p className="mt-2 max-w-3xl text-muted-foreground">
            Rina sells sarees from her flat in Mirpur. Orders arrive as Facebook comments, Messenger chats and WhatsApp voice-note follow-ups.
            Jhuri works on a 360px phone, in Bangla first, with one clear action per screen — and every AI decision is written down on the
            <Link href="/audit" className="mx-1 underline">audit log</Link>so she, and you, can check it.
          </p>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
