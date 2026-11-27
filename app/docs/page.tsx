import { PublicPage, Section } from "@/components/jhuri/public-shell";

export const metadata = { title: "Docs" };

export default function DocsPage() {
  return (
    <PublicPage title="Docs" intro="Seller guide, admin guide and setup.">
      <nav aria-label="On this page" className="flex flex-wrap gap-3 text-sm"><a className="underline" href="#seller">Seller guide</a><a className="underline" href="#admin">Admin guide</a><a className="underline" href="#setup">Setup</a></nav>
      <Section id="seller" title="Seller guide">
        <ol>
          <li><strong>Today</strong> shows what needs you: orders to confirm, payments to check, parcels to ship, low stock and approvals. Tap a tile to go straight there.</li>
          <li><strong>Inbox</strong> collects Facebook comments, Messenger and WhatsApp. Open a chat and tap <em>Read order details</em>: each field shows a ✓ when code has checked it. Fix anything, choose the payment mode and tap <em>Create order</em>. Stock is held and the order link is sent (inside the 24-hour window).</li>
          <li><strong>Replies:</strong> tap <em>Suggest reply</em> for a draft in the customer&apos;s language with its sources. It stays labelled “AI draft” until you edit or send it. Outside the 24-hour window Messenger replies are blocked; WhatsApp needs an approved template.</li>
          <li><strong>Payments:</strong> customers pay by bKash/Nagad and submit the TrxID or a screenshot on their order link. Exact matches confirm the order automatically. Short payments and reused TrxIDs appear in <em>Approvals</em>.</li>
          <li><strong>Shipping:</strong> on a confirmed order, Jhuri suggests a courier with a reason. Tap <em>Book</em>; the tracking number reaches the customer. Mark returns to put units back in stock.</li>
          <li><strong>Products:</strong> edit stock inline (it cannot go below units held for open orders) or import a CSV: <code>code,title_en,title_bn,category,price,color,size,stock</code>.</li>
          <li><strong>Post Studio:</strong> pick a product and language; edit the draft, then copy it to Facebook.</li>
          <li><strong>Live selling:</strong> start a session; comments with a product code hold stock for 15 minutes; confirm claims to create orders; end the live to release the rest.</li>
          <li><strong>Customers:</strong> see history, risk score with reasons (advice only), consent and what Jhuri remembers — delete any memory with one tap.</li>
          <li><strong>Invoice / packing slip:</strong> from any order, print an invoice and a packing slip that says how much cash to collect.</li>
        </ol>
      </Section>
      <Section id="admin" title="Admin guide">
        <ul>
          <li><strong>/admin</strong> lists shops, roles, AI usage per key and per task (with fallback rates and circuit-breaker state) and pending approvals. Anonymous visitors see demo shops only, with names masked.</li>
          <li><strong>Demo reset:</strong> sign in at <a className="underline" href="/demo-admin">/demo-admin</a> and press <em>Reset demo shops</em>. The database function refuses non-admins and real tenants, and logs itself. A daily Vercel Cron does the same.</li>
          <li><strong>/audit</strong> filters the append-only audit log and the AI decision log; export either as CSV.</li>
          <li><strong>Roles:</strong> owner (everything), staff (no settings or payouts), reseller (shared products and own orders). Roles live only in <code>shop_members</code>.</li>
        </ul>
      </Section>
      <Section id="setup" title="Setup">
        <ol>
          <li>Clone the repo and run <code>npm install</code>.</li>
          <li>Copy <code>.env.example</code> to <code>.env.local</code>. Add LLM keys (any number of <code>GEMINI_API_KEY_n</code>, <code>GROQ_API_KEY_n</code>, <code>OPENROUTER_API_KEY_n</code>) and model IDs from each provider&apos;s model list.</li>
          <li><strong>Without Supabase:</strong> <code>npm run dev</code> boots an embedded PGlite database with the same migrations and seed in <code>.data/</code>.</li>
          <li><strong>With Supabase:</strong> create a project, set the four Supabase variables, then <code>npx supabase link --project-ref &lt;ref&gt;</code>, <code>npx supabase db push</code>, create a private Storage bucket named <code>uploads</code>, and run <code>npm run seed</code>.</li>
          <li>Optional: <code>npm run embed:kb</code> regenerates <code>supabase/seed/embeddings.json</code> for the knowledge base.</li>
          <li>Tests: <code>npm test</code> (Vitest, in-memory database, providers mocked) and <code>npx playwright test</code> against a running server.</li>
          <li>Deploy: <code>vercel link</code>, add env vars with <code>vercel env add</code> (plus <code>CRON_SECRET</code> and <code>SESSION_SECRET</code>), then <code>vercel --prod</code>.</li>
        </ol>
      </Section>
    </PublicPage>
  );
}
