import Link from "next/link";
import { Pill } from "@/components/jhuri/brand";
import { PublicPage, Section } from "@/components/jhuri/public-shell";
import { getSellerCtx } from "@/lib/context";
import { asService } from "@/lib/db";
import { maskName } from "@/lib/domain/text";
import { DEMO_USERS } from "@/lib/seed/constants";
import { ResetButton } from "./reset-button";

export const metadata = { title: "Admin console" };
export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const ctx = await getSellerCtx();
  const admin = !!ctx?.isPlatformAdmin;
  const demoAdmin = admin && ctx?.userId === DEMO_USERS.admin.id;
  const scope = admin ? "true" : "s.is_demo"; // anonymous: demo shops only
  const d = await asService(async (tx) => ({
    shops: await tx.query<{ id: string; name: string; district: string; is_demo: boolean; members: number; orders: number; pending: number }>(
      `select s.id, s.name, s.district, s.is_demo, (select count(*)::int from shop_members m where m.shop_id=s.id) members,
              (select count(*)::int from orders o where o.shop_id=s.id) orders, (select count(*)::int from approvals a where a.shop_id=s.id and a.status='pending') pending
       from shops s where ${scope} order by s.created_at`),
    members: await tx.query<{ shop: string; full_name: string; role: string }>(
      `select s.name shop, p.full_name, m.role from shop_members m join shops s on s.id=m.shop_id join profiles p on p.id=m.user_id where ${scope} order by s.name, m.role`),
    byKey: await tx.query<{ key: string; ok: number; fail: number; avg_ms: number | null }>(
      `with a as (select r.shop_id, x->>'key' key, (x->>'ok')::boolean ok, (x->>'ms')::int ms from agent_runs r, jsonb_array_elements(case when jsonb_typeof(r.attempts)='array' then r.attempts else '[]'::jsonb end) x where not r.is_seed)
       select key, count(*) filter (where ok)::int ok, count(*) filter (where not ok)::int fail, round(avg(ms) filter (where ok))::int avg_ms
       from a left join shops s on s.id=a.shop_id where s.id is null or ${scope} group by key order by key`),
    byTask: await tx.query<{ task: string; calls: number; none: number; provider: number; rules: number; avg_ms: number | null; seeded: number }>(
      `select r.task, count(*) filter (where not r.is_seed)::int calls, count(*) filter (where not r.is_seed and r.fallback='none')::int none,
              count(*) filter (where not r.is_seed and r.fallback='provider')::int provider, count(*) filter (where not r.is_seed and r.fallback='rules')::int rules,
              round(avg(r.latency_ms) filter (where not r.is_seed and r.fallback <> 'rules'))::int avg_ms, count(*) filter (where r.is_seed)::int seeded
       from agent_runs r left join shops s on s.id=r.shop_id where s.id is null or ${scope} group by r.task order by r.task`),
    breakers: await tx.query<{ key: string; n: number }>("select substr(key, 4) key, sum(count)::int n from rate_limits where key like 'cb:%' and window_start > now() - interval '60 seconds' group by 1 having sum(count) >= 3"),
    approvals: await tx.query<{ shop: string; action: string; reason: string; status: string }>(
      `select s.name shop, a.action, a.reason, a.status from approvals a join shops s on s.id=a.shop_id where ${scope} and a.status='pending' order by a.created_at desc limit 20`),
  }));
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  return (
    <PublicPage wide title="Admin console" intro={admin ? `Signed in as ${ctx!.name} (platform admin).` : "Read-only public view of the demo tenants. Personal data is masked. Sign in as the demo admin to reset demo shops."}>
      <div className="flex flex-wrap gap-2">
        {!admin && <Link href="/demo-admin" className="inline-flex min-h-11 items-center rounded-lg bg-brand px-4 font-medium text-white">Sign in as demo admin</Link>}
        {demoAdmin && <ResetButton />}
        <Link href="/audit" className="inline-flex min-h-11 items-center rounded-lg border border-input bg-white px-4 font-medium">Audit & AI decision log</Link>
      </div>
      <Section title="Shops">
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted text-left"><tr><th className="p-2">Shop</th><th className="p-2">District</th><th className="p-2">Type</th><th className="p-2 text-right">Members</th><th className="p-2 text-right">Orders</th><th className="p-2 text-right">Pending approvals</th></tr></thead>
          <tbody>{d.shops.map((s) => <tr key={s.id} className="border-t border-border"><td className="p-2 font-medium">{s.name}</td><td className="p-2">{s.district}</td><td className="p-2">{s.is_demo ? <Pill tone="amber">demo</Pill> : <Pill tone="teal">real</Pill>}</td><td className="num p-2 text-right">{s.members}</td><td className="num p-2 text-right">{s.orders}</td><td className="num p-2 text-right">{s.pending}</td></tr>)}</tbody></table></div>
      </Section>
      <Section title="Roles">
        <ul className="grid gap-1 text-sm sm:grid-cols-2">{d.members.map((m, i) => <li key={i}>{m.shop} · {admin ? m.full_name : maskName(m.full_name)} · <strong>{m.role}</strong></li>)}</ul>
      </Section>
      <Section title="AI monitor — live calls per key">
        <p className="text-sm text-muted-foreground">Counts every attempt the router made (key aliases only; keys are never logged). Seeded history is excluded here.</p>
        {d.byKey.length === 0 ? <p className="text-sm">No live AI calls yet on this deployment. Run the <Link href="/demo-user" className="underline">demo</Link>.</p> : (
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted text-left"><tr><th className="p-2">Key</th><th className="p-2 text-right">OK</th><th className="p-2 text-right">Failed</th><th className="p-2 text-right">Failure rate</th><th className="p-2 text-right">Avg latency</th><th className="p-2">Breaker</th></tr></thead>
            <tbody>{d.byKey.map((k) => <tr key={k.key} className="border-t border-border"><td className="order-no p-2">{k.key}</td><td className="num p-2 text-right">{k.ok}</td><td className="num p-2 text-right">{k.fail}</td><td className="num p-2 text-right">{pct(k.fail, k.ok + k.fail)}</td><td className="num p-2 text-right">{k.avg_ms ?? "—"} ms</td><td className="p-2">{d.breakers.some((b) => b.key === k.key) ? <Pill tone="red">open</Pill> : <Pill tone="emerald">closed</Pill>}</td></tr>)}</tbody></table></div>
        )}
      </Section>
      <Section title="AI monitor — per task, with fallback rates">
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted text-left"><tr><th className="p-2">Task</th><th className="p-2 text-right">Live runs</th><th className="p-2 text-right">First choice</th><th className="p-2 text-right">Provider fallback</th><th className="p-2 text-right">Rules/template fallback</th><th className="p-2 text-right">Avg latency</th><th className="p-2 text-right">Seeded history</th></tr></thead>
          <tbody>{d.byTask.map((t) => <tr key={t.task} className="border-t border-border"><td className="p-2">{t.task}</td><td className="num p-2 text-right">{t.calls}</td><td className="num p-2 text-right">{pct(t.none, t.calls)}</td><td className="num p-2 text-right">{pct(t.provider, t.calls)}</td><td className="num p-2 text-right">{pct(t.rules, t.calls)}</td><td className="num p-2 text-right">{t.avg_ms ?? "—"} ms</td><td className="num p-2 text-right">{t.seeded}</td></tr>)}</tbody></table></div>
      </Section>
      <Section title="Pending approvals">
        {d.approvals.length === 0 ? <p className="text-sm">None.</p> : <ul className="space-y-1 text-sm">{d.approvals.map((a, i) => <li key={i}><strong>{a.shop}</strong> · {a.action.replace(/_/g, " ")} — {a.reason.replace(/(?:\+?88)?01[3-9]\d{8}/g, "[phone]")}</li>)}</ul>}
      </Section>
    </PublicPage>
  );
}
