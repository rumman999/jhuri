import Link from "next/link";
import { Pill } from "@/components/jhuri/brand";
import { PublicPage } from "@/components/jhuri/public-shell";
import { queryAudit } from "@/lib/audit-query";
import { formatDhaka } from "@/lib/domain/text";

export const metadata = { title: "Audit log" };
export const dynamic = "force-dynamic";

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ shop?: string; actor?: string; q?: string; view?: string }> }) {
  const sp = await searchParams;
  const view = sp.view === "ai" ? "ai" : "audit";
  const d = await queryAudit({ ...sp, view });
  const qs = new URLSearchParams(Object.entries({ ...sp, view }).filter(([, v]) => v) as [string, string][]).toString();
  return (
    <PublicPage wide title="Audit & AI decision log" intro="Every change to orders, payments, stock and settings, and every AI run — demo shops only, personal data masked. Audit rows are append-only.">
      <form className="flex flex-wrap items-end gap-2" method="get">
        <div className="inline-flex rounded-md border border-border bg-muted p-0.5" role="tablist">
          {(["audit", "ai"] as const).map((v) => <Link key={v} role="tab" aria-selected={view === v} href={`/audit?view=${v}`} className={`min-h-9 rounded px-3 py-1.5 text-sm ${view === v ? "bg-white font-medium shadow-sm" : "text-muted-foreground"}`}>{v === "audit" ? "Audit log" : "AI decisions"}</Link>)}
        </div>
        <input type="hidden" name="view" value={view} />
        <label className="grid text-sm">Shop<select name="shop" defaultValue={sp.shop ?? ""} className="h-10 rounded-lg border border-input bg-white px-2"><option value="">All demo shops</option>{d.shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        {view === "audit" && <label className="grid text-sm">Actor<select name="actor" defaultValue={sp.actor ?? ""} className="h-10 rounded-lg border border-input bg-white px-2"><option value="">Any</option><option value="user">User</option><option value="agent">Agent</option><option value="system">System</option></select></label>}
        <label className="grid text-sm">{view === "audit" ? "Action contains" : "Agent/task contains"}<input name="q" defaultValue={sp.q} className="h-10 rounded-lg border border-input bg-white px-2" /></label>
        <button className="h-10 rounded-lg bg-brand px-4 text-sm font-medium text-white">Filter</button>
        <a href={`/api/audit/csv?${qs}`} className="inline-flex h-10 items-center rounded-lg border border-input bg-white px-4 text-sm font-medium">Export CSV</a>
      </form>
      <div className="overflow-x-auto rounded-lg border border-border bg-white">
        {view === "audit" ? (
          <table className="w-full text-sm"><thead className="bg-muted text-left"><tr><th className="p-2">When</th><th className="p-2">Shop</th><th className="p-2">Actor</th><th className="p-2">Action</th><th className="p-2">Entity</th><th className="p-2">Detail</th></tr></thead>
            <tbody>{d.audit.map((r, i) => <tr key={i} className="border-t border-border align-top"><td className="whitespace-nowrap p-2">{formatDhaka(r.created_at)}</td><td className="p-2">{r.shop}</td><td className="p-2"><Pill tone={r.actor_type === "agent" ? "amber" : r.actor_type === "user" ? "teal" : "stone"}>{r.actor_type}</Pill> <span className="order-no text-xs">{r.actor_id}</span></td><td className="order-no p-2">{r.action}</td><td className="p-2">{r.entity} <span className="order-no text-xs text-muted-foreground">{r.entity_id}</span></td><td className="max-w-md break-words p-2 text-xs text-muted-foreground">{r.diff}</td></tr>)}</tbody></table>
        ) : (
          <table className="w-full text-sm"><thead className="bg-muted text-left"><tr><th className="p-2">When</th><th className="p-2">Shop</th><th className="p-2">Agent · task</th><th className="p-2">Provider · key</th><th className="p-2">Fallback</th><th className="p-2">Decision</th><th className="p-2">Redacted input</th><th className="p-2">Checks</th></tr></thead>
            <tbody>{d.ai.map((r, i) => <tr key={i} className="border-t border-border align-top"><td className="whitespace-nowrap p-2">{formatDhaka(r.created_at)}{r.is_seed ? <Pill tone="stone" className="ml-1">seeded</Pill> : null}</td><td className="p-2">{r.shop}</td><td className="p-2">{r.agent} · {r.task}</td><td className="order-no p-2 text-xs">{r.key_alias ?? r.provider ?? "—"} · {r.latency_ms}ms</td><td className="p-2">{r.fallback}</td><td className="p-2">{r.decision}</td><td className="max-w-xs break-words p-2 text-xs">{r.input_redacted}</td><td className="max-w-xs break-words p-2 text-xs text-muted-foreground">{r.checks}</td></tr>)}</tbody></table>
        )}
      </div>
    </PublicPage>
  );
}
