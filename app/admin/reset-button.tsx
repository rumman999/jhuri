"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function ResetButton() {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button variant="destructive" disabled={pending} onClick={() => {
      if (!window.confirm("Reset both demo shops to their seeded state? Real tenants are never touched.")) return;
      start(async () => {
        const r = await fetch("/api/admin/reset", { method: "POST" });
        const j = await r.json();
        if (!r.ok) toast.error(j.error); else { toast.success("Demo shops reset"); router.refresh(); }
      });
    }}>{pending ? "Resetting…" : "Reset demo shops"}</Button>
  );
}
