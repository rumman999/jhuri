import { PublicPage, Section } from "@/components/jhuri/public-shell";
import { asService } from "@/lib/db";

export const metadata = { title: "Security & responsible AI" };
export const dynamic = "force-dynamic";

const STRIDE: Array<[string, string, string]> = [
  ["Spoofing", "Someone signs in as a seller, or guesses a customer's order link.", "Supabase Auth (or signed, HttpOnly session cookies locally); order links use random UUIDv4 tokens; OTP before data export/deletion; rate limits on login, OTP and public endpoints."],
  ["Tampering", "A staff member edits history, or a customer submits a reused TrxID.", "Audit log is append-only by trigger (UPDATE always fails; DELETE only inside reset_demo_shop()); TrxIDs are unique per method; duplicates go to Approvals; prices always come from the catalogue, never from chat text."],
  ["Repudiation", "“The AI cancelled my order, not me.”", "Every agent run and decision (auto or approval) is logged with actor type, checks and key alias; /audit exports CSV."],
  ["Information disclosure", "One shop reads another shop's customers; PII leaks to LLM providers.", "Row-level security on every table, tested with two shops; phones/TrxIDs/house numbers tokenised before any LLM call; agent_runs stores redacted input only; public pages mask phones (01XXX-XXX789)."],
  ["Denial of service", "Bots hammer the public order page or burn the AI quota.", "Postgres-backed fixed-window limits (serverless has no shared memory); per-key circuit breakers; per-shop daily AI cap; rule-based fallbacks keep order capture working."],
  ["Elevation of privilege", "Staff approves a payout; a reseller reads all products.", "Roles live only in shop_members; payouts and settings are owner-only by RLS; resellers see only products shared with them and their own orders; reseller orders are created by a service that checks the share."],
];

const ROLES: Array<[string, string, string, string, string]> = [
  ["Orders, inbox, products, stock", "✓", "✓", "own orders only", "read-only, masked"],
  ["Payments & approvals", "✓", "✓ (not payouts)", "—", "read-only, masked"],
  ["Settings (fees, AI cap, brand voice)", "✓", "—", "—", "—"],
  ["Reseller payouts", "approve", "—", "request", "—"],
  ["Shared catalogue", "manage", "read", "shared items only", "—"],
  ["Demo reset", "—", "—", "—", "signed-in demo admin only"],
];

export default async function SecurityPage() {
  const policies = await asService((tx) =>
    tx.query<{ tablename: string; n: number; names: string }>(
      "select tablename, count(*)::int n, string_agg(policyname, ', ' order by policyname) names from pg_policies where schemaname='public' group by tablename order by tablename",
    ),
  );
  const rls = await asService((tx) => tx.query<{ relname: string; rls: boolean }>("select c.relname, c.relrowsecurity rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' order by 1"));
  const off = rls.filter((r) => !r.rls).map((r) => r.relname);
  return (
    <PublicPage wide title="Security & responsible AI" intro="Threats we designed against, how tenancy is enforced, and the rules our AI follows.">
      <Section title="STRIDE threat model">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left"><tr><th className="p-2">Threat</th><th className="p-2">Example</th><th className="p-2">Mitigation</th></tr></thead>
            <tbody>{STRIDE.map(([a, b, c]) => <tr key={a} className="border-t border-border align-top"><td className="p-2 font-medium">{a}</td><td className="p-2">{b}</td><td className="p-2">{c}</td></tr>)}</tbody>
          </table>
        </div>
      </Section>
      <Section title="Row-level security (live from the database)">
        <p>RLS is enabled on {rls.length - off.length} of {rls.length} tables{off.length ? ` (not on: ${off.join(", ")})` : ""}. Anonymous database access is revoked; public pages are served by the server with token checks.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left"><tr><th className="p-2">Table</th><th className="p-2">Policies</th></tr></thead>
            <tbody>{policies.map((p) => <tr key={p.tablename} className="border-t border-border"><td className="order-no p-2">{p.tablename}</td><td className="p-2 text-muted-foreground">{p.names}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="text-sm text-muted-foreground">Membership checks use security-definer helpers (app.has_role, app.my_role) so policies never recurse. Cross-shop isolation, staff/reseller limits and audit immutability are covered by automated tests.</p>
      </Section>
      <Section title="Role matrix">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left"><tr><th className="p-2">Capability</th><th className="p-2">Owner</th><th className="p-2">Staff</th><th className="p-2">Reseller</th><th className="p-2">Platform admin</th></tr></thead>
            <tbody>{ROLES.map((r) => <tr key={r[0]} className="border-t border-border">{r.map((c, i) => <td key={i} className="p-2">{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <p className="text-sm text-muted-foreground">Customers have no account: they use a private order link, and need an OTP to the phone on the order to export or delete their data.</p>
      </Section>
      <Section title="Responsible AI policy">
        <ul>
          <li><strong>Language, not decisions.</strong> Models extract fields and draft text. Prices, stock, payment matching, courier choice and risk are computed by code you can read.</li>
          <li><strong>PII minimisation.</strong> Bangla digits are normalised, phones and TrxIDs are found by regex and replaced with tokens, house/flat numbers are masked — then the model is called. Logs keep only redacted input.</li>
          <li><strong>Free-tier providers may use inputs for training.</strong> This prototype uses free tiers of Gemini, Groq and OpenRouter; that is exactly why PII is stripped before any call. Production plan: paid tiers or self-hosted models under data-processing agreements.</li>
          <li><strong>Humans approve money.</strong> Payment mismatches and duplicates, cancellations after confirmation, refunds, payouts, orders over ৳10,000, high-risk customers and marketing messages always wait for a person.</li>
          <li><strong>Risk advises, never blocks.</strong> The score is a published formula (shop return rate, past returns, unreachable phone, address completeness, first-order COD value). Names and districts are not inputs; a fairness test checks that two customers with identical history get identical scores.</li>
          <li><strong>Labelled drafts.</strong> AI replies and posts carry an “AI draft” label until a person edits or sends them. Fallback text is labelled as a template/sample.</li>
          <li><strong>Consent.</strong> Marketing goes only to customers who opted in; thank-you messages need order-update consent.</li>
        </ul>
      </Section>
      <Section title="Data residency & sovereignty">
        <ul>
          <li>Database region: the Supabase project region chosen at setup (recommended: ap-southeast-1, Singapore, the nearest region to Bangladesh). This deployment&apos;s region is shown on <a className="underline" href="/data">/data</a>.</li>
          <li>Path to Bangladesh hosting: the app is plain Postgres + Node.js; it can move to a Bangladesh-hosted Postgres and container platform without code changes (only connection strings).</li>
          <li>Legal references (for example Bangladesh&apos;s data-protection framework and Meta/WhatsApp platform terms) must be verified with counsel before production — <em>to be verified</em>.</li>
        </ul>
      </Section>
      <Section title="Web security headers">
        <ul>
          <li>Content-Security-Policy with a per-request nonce for scripts (<code>&apos;strict-dynamic&apos;</code>), <code>frame-ancestors &apos;none&apos;</code>, <code>object-src &apos;none&apos;</code>.</li>
          <li><code>style-src &apos;self&apos; &apos;unsafe-inline&apos;</code> — documented tradeoff: Recharts, Mermaid and Next.js font loading inject inline styles. Styles cannot execute script, so the risk is limited to CSS injection.</li>
          <li>HSTS (2 years, preload), X-Content-Type-Options nosniff, strict Referrer-Policy, Permissions-Policy denying camera/mic/location.</li>
          <li>Uploads: PNG/JPEG/WebP only, checked by magic bytes, ≤3 MB, stored privately and served only to members of the owning shop.</li>
        </ul>
      </Section>
    </PublicPage>
  );
}
