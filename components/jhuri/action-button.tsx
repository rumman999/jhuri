"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type Result = { ok: boolean; error?: string; data?: unknown };

/** Runs a bound server action with toast feedback. */
export function ActionButton({ action, label, done, variant, size, confirm, className }: {
  action: () => Promise<Result>; label: React.ReactNode; done?: string; variant?: "default" | "outline" | "destructive" | "secondary" | "ghost" | "marigold"; size?: "default" | "sm" | "lg"; confirm?: string; className?: string;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button variant={variant} size={size} className={className} disabled={pending} onClick={() => {
      if (confirm && !window.confirm(confirm)) return;
      start(async () => {
        const r = await action();
        if (!r.ok) toast.error(r.error ?? "Failed");
        else {
          if (done) toast.success(done);
          router.refresh();
        }
      });
    }}>{label}</Button>
  );
}
