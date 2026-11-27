"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/jhuri/brand";

export default function DemoAdmin() {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/demo/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ who: "admin" }) })
      .then(async (r) => { if (!r.ok) throw new Error((await r.json()).error); router.replace("/admin"); })
      .catch((e) => setErr(e.message));
  }, [router]);
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4">
      <Logo />
      <p>{err ? `Could not open the demo admin: ${err}` : "Signing in to the demo platform admin…"}</p>
    </main>
  );
}
