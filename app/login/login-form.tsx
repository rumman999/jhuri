"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm({ next, demoOnly }: { next: string; demoOnly?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const go = (url: string, body: unknown, dest = next) =>
    start(async () => {
      setError(null);
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({ error: "Network error" }));
      if (!r.ok) return setError(j.error ?? "Sign-in failed");
      router.push(dest);
      router.refresh();
    });

  if (demoOnly) {
    return (
      <div className="grid gap-2">
        <Button disabled={pending} onClick={() => go("/api/demo/session", { who: "rina" })}>Rina — shop owner</Button>
        <Button variant="outline" disabled={pending} onClick={() => go("/api/demo/session", { who: "staff" })}>Shila — staff</Button>
        <Button variant="outline" disabled={pending} onClick={() => go("/api/demo/session", { who: "reseller" })}>Tania — reseller</Button>
        <Button variant="outline" disabled={pending} onClick={() => go("/api/demo/session", { who: "admin" }, "/admin")}>Platform admin</Button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    );
  }
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        go("/api/auth/login", { email: f.get("email"), password: f.get("password") });
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="password">Password</Label>
        <Input id="password" name="password" type="password" autoComplete="current-password" required minLength={6} />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
    </form>
  );
}
