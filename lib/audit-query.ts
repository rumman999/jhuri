import "server-only";
import { asService } from "@/lib/db";
import { scrubForLog } from "@/lib/domain/redact";

export interface AuditFilter { shop?: string; actor?: string; q?: string; view?: "audit" | "ai" }

/** Public governance views read demo shops only, with PII scrubbed. */
export async function queryAudit(f: AuditFilter, limit = 200) {
  const actor = ["user", "agent", "system"].includes(f.actor ?? "") ? f.actor! : null;
  const shop = /^[0-9a-f-]{36}$/.test(f.shop ?? "") ? f.shop! : null;
  const q = f.q?.slice(0, 40) || null;
  return asService(async (tx) => {
    const shops = await tx.query<{ id: string; name: string }>("select id, name from shops where is_demo order by name");
    if (f.view === "ai") {
      const rows = await tx.query<{ created_at: Date; shop: string; agent: string; task: string; provider: string | null; key_alias: string | null; latency_ms: number; fallback: string; decision: string; input_redacted: string; checks: unknown; is_seed: boolean }>(
        `select r.created_at, s.name shop, r.agent, r.task, r.provider, r.key_alias, r.latency_ms, r.fallback, r.decision, r.input_redacted, r.checks, r.is_seed
         from agent_runs r join shops s on s.id=r.shop_id where s.is_demo and ($1::uuid is null or s.id=$1) and ($2::text is null or r.agent ilike '%'||$2||'%' or r.task ilike '%'||$2||'%')
         order by r.created_at desc limit $3`, [shop, q, limit]);
      return { shops, ai: rows.map((r) => ({ ...r, input_redacted: scrubForLog(r.input_redacted), checks: JSON.stringify(r.checks) })), audit: [] };
    }
    const rows = await tx.query<{ created_at: Date; shop: string; actor_type: string; actor_id: string | null; action: string; entity: string; entity_id: string | null; diff: unknown }>(
      `select a.created_at, s.name shop, a.actor_type, a.actor_id, a.action, a.entity, a.entity_id, a.diff from audit_logs a join shops s on s.id=a.shop_id
       where s.is_demo and ($1::uuid is null or s.id=$1) and ($2::text is null or a.actor_type=$2) and ($3::text is null or a.action ilike '%'||$3||'%')
       order by a.created_at desc, a.id desc limit $4`, [shop, actor, q, limit]);
    return { shops, ai: [], audit: rows.map((r) => ({ ...r, actor_id: r.actor_type === "user" ? `user:${(r.actor_id ?? "").slice(0, 8)}` : r.actor_id, entity_id: (r.entity_id ?? "").slice(0, 8), diff: scrubForLog(JSON.stringify(r.diff)) })) };
  });
}
