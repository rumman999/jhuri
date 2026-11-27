import { Mermaid } from "@/components/jhuri/mermaid";
import { PublicPage, Section } from "@/components/jhuri/public-shell";
import { asService, dbKind } from "@/lib/db";

export const metadata = { title: "Data" };
export const dynamic = "force-dynamic";

const PII = new Set(["name", "phone_e164", "address", "ship_name", "ship_phone", "ship_address", "sender_phone", "full_name", "phone", "handle", "body"]);

const PII_FLOW = `flowchart LR
  C[Customer message\\nname · phone · address] --> N[Normalise Bangla digits]
  N --> RX[Regex: phone, TrxID]
  RX --> TK[Tokenise: PHONE_1, TRX_1, HOUSE_1]
  TK -->|redacted text only| LLM[LLM provider]
  LLM --> RS[Restore tokens on our server]
  RS --> DB[(orders / customers\\nRLS per shop)]
  TK --> LOG[(agent_runs:\\nredacted input only)]
  DB --> PUB[Order link:\\nphone masked 01XXX-XXX789]
  DB -->|OTP-verified request| EX[Export JSON]
  DB -->|OTP-verified request| DEL[Delete = anonymise\\norders kept for accounts]`;

const RETENTION: Array<[string, string, string]> = [
  ["Orders, payments, shipments", "Kept for the shop's accounts", "On customer deletion: name/phone/address anonymised; amounts kept."],
  ["Customer profile", "Until the customer deletes it or the shop removes it", "Deletion via order link + OTP."],
  ["Conversations & messages", "Proposed: 12 months", "Older threads to be purged by the daily job (not yet enabled — proposed)."],
  ["Customer memory (preferences)", "Each fact has its own expiry (90–180 days)", "Viewable and deletable by the seller; removed on customer deletion."],
  ["Agent runs (AI log)", "Redacted input only; proposed 12 months", "Never contains raw phone or TrxID (tested)."],
  ["Audit log", "Append-only, kept", "Demo shops are reset daily; real tenants are never reset."],
  ["Payment screenshots", "Private storage; proposed 90 days", "Served only to members of the owning shop."],
  ["Rate-limit counters", "Rolling windows", "Purged daily."],
];

export default async function DataPage() {
  const kind = await dbKind();
  const { cols, fks } = await asService(async (tx) => ({
    cols: await tx.query<{ table_name: string; column_name: string; data_type: string; is_nullable: string }>(
      "select table_name, column_name, data_type, is_nullable from information_schema.columns where table_schema='public' order by table_name, ordinal_position"),
    fks: await tx.query<{ src: string; dst: string; col: string }>(
      `select tc.table_name src, ccu.table_name dst, kcu.column_name col from information_schema.table_constraints tc
       join information_schema.key_column_usage kcu on kcu.constraint_name=tc.constraint_name and kcu.table_schema=tc.table_schema
       join information_schema.constraint_column_usage ccu on ccu.constraint_name=tc.constraint_name and ccu.table_schema=tc.table_schema
       where tc.constraint_type='FOREIGN KEY' and tc.table_schema='public' and ccu.table_schema='public' and ccu.table_name <> 'shops'`),
  }));
  const tables = [...new Set(cols.map((c) => c.table_name))];
  const core = ["profiles", "shop_members", "products", "variants", "customers", "conversations", "messages", "orders", "order_items", "payments", "wallet_transactions", "shipments", "live_claims", "agent_runs", "approvals"];
  const er = "erDiagram\n" + [...new Set(fks.filter((f) => core.includes(f.src) && core.includes(f.dst)).map((f) => `  ${f.dst} ||--o{ ${f.src} : "${f.col}"`))].join("\n") + "\n  shops ||--o{ orders : \"shop_id (every table)\"";
  return (
    <PublicPage wide title="Data" intro="What Jhuri stores, where personal data flows, and how long it is kept. Generated from the live schema.">
      <Section title="Storage">
        <ul>
          <li>Database: {kind === "supabase" ? "Supabase Postgres (region set at project creation; recommended ap-southeast-1 Singapore)." : "embedded PGlite running the same migrations — this deployment has no Supabase project configured, so data is ephemeral."}</li>
          <li>Money is stored as integer taka (bigint). Every business table carries <code>shop_id</code>; RLS limits rows to members of that shop.</li>
          <li>Columns marked <strong>PII</strong> below are personal data.</li>
        </ul>
        <a href="/api/data/sample" className="inline-flex min-h-11 items-center rounded-lg bg-brand px-4 font-medium text-white">Download anonymised sample (CSV)</a>
      </Section>
      <Mermaid title="Entity relationships (core tables)" chart={er} />
      <Mermaid title="PII flow" chart={PII_FLOW} />
      <Section title="Retention">
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted text-left"><tr><th className="p-2">Data</th><th className="p-2">Retention</th><th className="p-2">Notes</th></tr></thead>
          <tbody>{RETENTION.map((r) => <tr key={r[0]} className="border-t border-border align-top">{r.map((c, i) => <td key={i} className="p-2">{c}</td>)}</tr>)}</tbody></table></div>
      </Section>
      <Section title={`Data dictionary (${tables.length} tables)`}>
        <div className="grid gap-3 md:grid-cols-2">
          {tables.map((t) => (
            <details key={t} className="rounded-md border border-border bg-white p-3">
              <summary className="order-no cursor-pointer font-medium">{t}</summary>
              <table className="mt-2 w-full text-xs"><tbody>
                {cols.filter((c) => c.table_name === t).map((c) => (
                  <tr key={c.column_name} className="border-t border-dashed border-input">
                    <td className="order-no py-1">{c.column_name}</td><td className="text-muted-foreground">{c.data_type}{c.is_nullable === "NO" ? " · required" : ""}</td>
                    <td>{PII.has(c.column_name) && !["shops", "products", "kb_documents"].includes(t) ? <span className="rounded bg-st-amber-bg px-1 text-st-amber">PII</span> : null}</td>
                  </tr>
                ))}
              </tbody></table>
            </details>
          ))}
        </div>
      </Section>
    </PublicPage>
  );
}
