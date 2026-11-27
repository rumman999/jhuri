import { handle, rateLimit } from "@/lib/api";
import { queryAudit } from "@/lib/audit-query";

export const GET = handle(async (req) => {
  await rateLimit("audit-csv", 20, 300);
  const sp = new URL(req.url).searchParams;
  const view = sp.get("view") === "ai" ? "ai" : "audit";
  const d = await queryAudit({ shop: sp.get("shop") ?? undefined, actor: sp.get("actor") ?? undefined, q: sp.get("q") ?? undefined, view }, 5000);
  const rows: Array<Record<string, unknown>> = view === "ai" ? d.ai : d.audit;
  const cols = Object.keys(rows[0] ?? { created_at: "" });
  const esc = (v: unknown) => { const s = v instanceof Date ? v.toISOString() : String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename=jhuri-${view}-log.csv` } });
});
