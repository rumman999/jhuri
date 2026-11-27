import { getTranslations } from "next-intl/server";
import type { SellerCtx } from "@/lib/context";
import { Logo, Pill } from "./brand";
import { LangToggle } from "./client-bits";
import { NavLink, type NavItem } from "./nav-link";
import { SignOutButton } from "./sign-out";

export function navFor(role: SellerCtx["role"]) {
  if (role === "reseller") {
    return {
      bottom: [
        { href: "/app", key: "today", icon: "home" },
        { href: "/app/catalog", key: "catalog", icon: "store" },
        { href: "/app/orders", key: "orders", icon: "receipt" },
        { href: "/app/commission", key: "commission", icon: "wallet" },
        { href: "/app/more", key: "more", icon: "grid" },
      ],
      side: [] as NavItem[],
    };
  }
  const side: NavItem[] = [
    { href: "/app/payments", key: "payments", icon: "card" },
    { href: "/app/approvals", key: "approvals", icon: "check" },
    { href: "/app/posts", key: "posts", icon: "megaphone" },
    { href: "/app/live", key: "live", icon: "radio" },
    { href: "/app/customers", key: "customers", icon: "users" },
  ];
  if (role === "owner") side.push({ href: "/app/resellers", key: "resellers", icon: "usersround" }, { href: "/app/settings", key: "settings", icon: "settings" });
  return {
    bottom: [
      { href: "/app", key: "today", icon: "home" },
      { href: "/app/inbox", key: "inbox", icon: "inbox" },
      { href: "/app/orders", key: "orders", icon: "receipt" },
      { href: "/app/products", key: "products", icon: "package" },
      { href: "/app/more", key: "more", icon: "grid" },
    ] as NavItem[],
    side,
  };
}

export async function AppShell({ ctx, children }: { ctx: SellerCtx; children: React.ReactNode }) {
  const t = await getTranslations();
  const nav = navFor(ctx.role);
  const labelled = (items: NavItem[]) => items.map((i) => ({ ...i, label: t(`nav.${i.key}`) }));
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[240px_1fr]">
      <aside className="no-print hidden border-r border-border bg-brand text-white md:flex md:flex-col md:gap-1 md:p-4" aria-label="Main">
        <Logo href="/app" className="mb-4 text-white [&_span]:text-white" />
        <nav className="flex flex-col gap-1">
          {labelled([...nav.bottom.filter((i) => i.key !== "more"), ...nav.side]).map((i) => (
            <NavLink key={i.href} item={i} variant="side" />
          ))}
        </nav>
        <div className="mt-auto space-y-2 pt-6 text-sm text-white/80">
          <div className="font-medium text-white">{ctx.shop.name}</div>
          <div>{ctx.name} · {ctx.role}</div>
          <SignOutButton className="w-full border-white/30 bg-transparent text-white hover:bg-white/10" label={t("common.signOut")} />
        </div>
      </aside>
      <div className="flex min-w-0 flex-col pb-20 md:pb-0">
        <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-border bg-paper/95 px-4 py-2 backdrop-blur-none">
          <div className="flex min-w-0 items-center gap-2">
            <Logo href="/app" className="md:hidden" />
            <span className="hidden truncate font-medium md:inline">{ctx.shop.name}</span>
            {ctx.shop.is_demo && <Pill tone="amber">{t("common.demoBadge")}</Pill>}
          </div>
          <LangToggle />
        </header>
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-5">
          {children}
        </main>
      </div>
      <nav className="no-print fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-white md:hidden" aria-label="Bottom">
        {labelled(nav.bottom).map((i) => (
          <NavLink key={i.href} item={i} variant="bottom" />
        ))}
      </nav>
    </div>
  );
}
