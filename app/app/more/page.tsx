import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { navFor } from "@/components/jhuri/app-shell";
import { PageHeader } from "@/components/jhuri/brand";
import { SignOutButton } from "@/components/jhuri/sign-out";
import { requireSeller } from "@/lib/context";

export default async function MorePage() {
  const ctx = await requireSeller();
  const t = await getTranslations();
  const nav = navFor(ctx.role);
  const items = ctx.role === "reseller" ? nav.bottom.filter((i) => i.key !== "more") : nav.side;
  return (
    <div className="space-y-4">
      <PageHeader title={t("nav.more")} sub={`${ctx.shop.name} · ${ctx.name} (${ctx.role})`} />
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-white">
        {items.map((i) => (
          <li key={i.href}><Link href={i.href} className="flex min-h-14 items-center justify-between px-4 hover:bg-muted">{t(`nav.${i.key}`)}<ChevronRight className="size-4 text-muted-foreground" aria-hidden /></Link></li>
        ))}
        <li><Link href="/docs" className="flex min-h-14 items-center justify-between px-4 hover:bg-muted">Help & guide<ChevronRight className="size-4 text-muted-foreground" aria-hidden /></Link></li>
        {ctx.shop.is_demo && <li><Link href="/demo-user" className="flex min-h-14 items-center justify-between px-4 hover:bg-muted">Live demo<ChevronRight className="size-4 text-muted-foreground" aria-hidden /></Link></li>}
      </ul>
      <SignOutButton label={t("common.signOut")} />
    </div>
  );
}
