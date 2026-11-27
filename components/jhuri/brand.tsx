import Link from "next/link";
import {
  Ban, CheckCircle2, CircleDashed, Clock, Package, PackageCheck, RotateCcw, ShieldAlert, Truck, Copy, Hourglass, XCircle,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

/** Woven-basket mark. */
export function BasketMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-7", className)} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round">
      <path d="M10.5 13a5.5 5.5 0 0 1 11 0" />
      <path d="M5 13h22l-2.8 13.5H7.8z" />
      <path d="M6.4 18.7h19.2M7.5 23h17M12.3 13l1.3 13.5M19.7 13l-1.3 13.5M16 13v13.5" strokeWidth={1.4} />
    </svg>
  );
}

export function Logo({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2 font-semibold text-brand", className)} aria-label="Jhuri home">
      <BasketMark />
      <span className="text-lg leading-none">
        Jhuri <span className="font-bangla font-medium">ঝুড়ি</span>
      </span>
    </Link>
  );
}

type Tone = "amber" | "teal" | "blue" | "emerald" | "red" | "stone";

const TONE: Record<Tone, string> = {
  amber: "bg-st-amber-bg text-st-amber",
  teal: "bg-st-teal-bg text-st-teal",
  blue: "bg-st-blue-bg text-st-blue",
  emerald: "bg-st-emerald-bg text-st-emerald",
  red: "bg-st-red-bg text-st-red",
  stone: "bg-st-stone-bg text-st-stone",
};

export const STATUS_STYLE: Record<string, { tone: Tone; icon: LucideIcon }> = {
  draft: { tone: "stone", icon: CircleDashed },
  awaiting_payment: { tone: "amber", icon: Clock },
  confirmed: { tone: "teal", icon: CheckCircle2 },
  packed: { tone: "teal", icon: Package },
  shipped: { tone: "blue", icon: Truck },
  delivered: { tone: "emerald", icon: PackageCheck },
  returned: { tone: "red", icon: RotateCcw },
  cancelled: { tone: "stone", icon: Ban },
  pending: { tone: "amber", icon: Hourglass },
  verified: { tone: "emerald", icon: CheckCircle2 },
  mismatch: { tone: "red", icon: ShieldAlert },
  duplicate: { tone: "red", icon: Copy },
  booked: { tone: "blue", icon: Truck },
  picked: { tone: "blue", icon: Truck },
  in_transit: { tone: "blue", icon: Truck },
  held: { tone: "amber", icon: Hourglass },
  expired: { tone: "stone", icon: XCircle },
  approved: { tone: "emerald", icon: CheckCircle2 },
  rejected: { tone: "red", icon: XCircle },
};

/** Status badge: always icon + word, never colour alone. */
export function StatusBadge({ status, label, className }: { status: string; label: string; className?: string }) {
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.draft;
  const Icon = s.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", TONE[s.tone], className)}>
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}

export function Pill({ tone = "stone", icon: Icon, children, className }: { tone?: Tone; icon?: LucideIcon; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium", TONE[tone], className)}>
      {Icon && <Icon className="size-3.5" aria-hidden />}
      {children}
    </span>
  );
}

export function EmptyState({ text, action }: { text: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-input px-6 py-10 text-center">
      <BasketMark className="size-10 text-muted-foreground" />
      <p className="max-w-sm text-muted-foreground">{text}</p>
      {action}
    </div>
  );
}

export function ComingSoon({ title, note }: { title: string; note: string }) {
  return (
    <div className="receipt p-5">
      <Pill tone="amber" icon={Hourglass}>Coming soon</Pill>
      <h3 className="mt-2 font-semibold">{title}</h3>
      <p className="text-sm text-muted-foreground">{note}</p>
    </div>
  );
}

export function PageHeader({ title, actions, sub }: { title: string; actions?: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {sub && <div className="text-sm text-muted-foreground">{sub}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
