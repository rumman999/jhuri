"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BadgeCheck, CreditCard, Home, Inbox, LayoutGrid, Megaphone, Package, Radio, ReceiptText, Settings, Store, Users, UsersRound, Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS = { home: Home, inbox: Inbox, receipt: ReceiptText, package: Package, grid: LayoutGrid, card: CreditCard, check: BadgeCheck, megaphone: Megaphone, radio: Radio, users: Users, usersround: UsersRound, settings: Settings, store: Store, wallet: Wallet };

export interface NavItem {
  href: string;
  key: string;
  icon: keyof typeof ICONS | string;
  label?: string;
}

export function NavLink({ item, variant }: { item: NavItem; variant: "side" | "bottom" }) {
  const path = usePathname();
  const active = item.href === "/app" ? path === "/app" : path.startsWith(item.href);
  const Icon = ICONS[item.icon as keyof typeof ICONS] ?? Home;
  if (variant === "bottom") {
    return (
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", active ? "text-brand" : "text-muted-foreground")}
      >
        <Icon className={cn("size-5", active && "stroke-[2.4]")} aria-hidden />
        {item.label}
      </Link>
    );
  }
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn("flex min-h-11 items-center gap-3 rounded-md px-3 text-[15px]", active ? "bg-white/15 font-semibold text-white" : "text-white/85 hover:bg-white/10")}
    >
      <Icon className="size-5" aria-hidden />
      {item.label}
    </Link>
  );
}
