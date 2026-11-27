# MASTER PROMPT — ঝুড়ি (Jhuri): AI Social Commerce for Bangladeshi Home-Based Sellers

## 0. EXECUTION
You are a senior full-stack engineer, AI architect and product designer working alone. Build, test and deploy the product below from this single prompt.
- Run all phases (Section 13) straight through without pausing. After each phase: build + type-check, fix errors, commit, print a 3-line summary, continue.
- Never ask questions; choose sensible defaults and log them in /docs/DECISIONS.md.
- Build order = priority. If time or quota runs out, what exists must work: no dead buttons, no broken routes, no fake data presented as real. Unbuilt features show a labelled "Coming soon" card.
- If a setup step fails (env var, CLI auth, migration), print the exact fix, continue with what works, and list it at the end.

## 1. PRODUCT
Bangladeshi home-based sellers (mostly women) run F-commerce shops on Facebook pages, Facebook Live and WhatsApp. Orders get lost in comments ("PP", "dam koto apu?"), bKash TrxIDs are checked by hand, addresses are retyped into courier panels, fake COD orders cause returns, and every post is written by hand.
Jhuri (ঝুড়ি, "basket") is a web app — "your shop's AI helper for Facebook and WhatsApp selling": every chat becomes an order that is paid, packed, shipped and tracked. AI handles language; code handles money and stock; the seller stays in control.
Users: Seller/Owner (Rina, saree seller in Mirpur, phone-first, low tech confidence), Staff (packs, replies), Reseller (sells Rina's catalog for commission), Customer (no account; uses a private order link), Platform Admin.

## 2. STACK & ENVIRONMENT (pin these versions)
- Next.js 15.x App Router (not 16), React 19, TypeScript strict, Tailwind CSS v4 (CSS-first config), shadcn/ui latest for Tailwind v4, Zod 3.x, react-hook-form, TanStack Table, Recharts, Mermaid (client-only), sonner, lucide-react.
- i18n: next-intl with cookie-based locale and NO URL prefix (routes stay exactly as in Section 10). Translate the seller app and public order page; documentation pages are English.
- Supabase: Postgres, Auth, RLS, Storage, extensions pgvector + pg_trgm. Migrations in /supabase/migrations, applied with `supabase db push`; seed via a TypeScript script using the service role.
- Vercel hosting (Hobby), public GitHub repo. Push env vars to Vercel with `vercel env add`.
- .env.local provides: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_DB_URL, GEMINI_API_KEY_1..3, GEMINI_MODEL, GEMINI_EMBED_MODEL, GROQ_API_KEY_1..3, GROQ_MODEL, OPENROUTER_API_KEY_1..3, OPENROUTER_MODEL, DEMO_MODE=true. Each numbered key is a separate account; pool them all. Never invent model IDs; read them from env. Embeddings use outputDimensionality=768. Create .env.example.
- Channels are typed adapters over a simulator: Facebook (comments, Messenger), WhatsApp, bKash, Nagad, Pathao, Steadfast, RedX. Adapters model real platform rules: Messenger/WhatsApp free-form replies only within 24h of the customer's last message; outside it, WhatsApp requires an approved template and Messenger is blocked. State honestly on /architecture that live APIs are swap-in.

## 3. ROLES & TENANCY
profiles(id, full_name, phone, is_platform_admin). Shop roles live only in shop_members: owner, staff, reseller. Every business table has shop_id; RLS limits rows to members of that shop. Staff cannot see payouts or settings; resellers see only shared products and their own orders. shops.is_demo separates demo from real tenants; public governance pages read demo shops only.

## 4. DATA MODEL
Money is integer taka (bigint). All tables have created_at/updated_at.
shops(id, name, slug, district, brand_voice jsonb, is_demo)
shop_members(shop_id, user_id, role)
products(id, shop_id, code e.g. "SR-12", title_bn, title_en, category, price, image_url, status)
variants(id, product_id, color, size, price, stock_qty, reserved_qty, low_stock_at)
customers(id, shop_id, name, phone_e164, address, district, tags[], orders_count, returns_count, consent_marketing)
conversations(id, shop_id, channel, customer_id, last_customer_msg_at, summary)
messages(id, conversation_id, direction, body, attachment_url, lang, intent)
outbound_messages(id, shop_id, conversation_id, kind, body, template, status[queued|sent|blocked_window|needs_approval], send_at)
orders(id, shop_id, order_no "JH-YYMM-####", public_token uuid, customer_id, conversation_id, reseller_id, source, status, payment_mode[prepaid|cod|cod_advance], subtotal, delivery_fee, discount, total, advance_due, ship_name, ship_phone, ship_address, ship_district, cancel_reason, idempotency_key unique)
Status flow: draft → awaiting_payment (prepaid or COD advance) → confirmed → packed → shipped → delivered | returned; COD without advance goes draft → confirmed. Any pre-ship state → cancelled.
order_items(id, order_id, variant_id, qty, unit_price)
wallet_transactions(id, shop_id, method[bkash|nagad], trx_id unique per method, amount, sender_phone, received_at, matched_order_id) — filled by the simulator.
payments(id, order_id, method, amount, trx_id, status[pending|verified|mismatch|duplicate], verified_by[rule|human])
shipments(id, order_id, courier, tracking_no, zone[inside_dhaka|sub_dhaka|outside_dhaka], fee, cod_amount, status, events jsonb)
reseller_products(shop_id, reseller_id, product_id, reseller_price); commission_ledger(id, reseller_id, order_id, amount, type[earned|paid])
live_sessions(id, shop_id, title, status); live_comments(id, session_id, handle, body, created_at); live_claims(id, session_id, comment_id, customer_id, variant_id, qty, status[held|confirmed|expired], expires_at)
posts(id, shop_id, product_id, lang, caption, hashtags, status)
kb_documents(id, shop_id null=global, title, body); kb_chunks(id, shop_id, document_id, content, embedding vector(768), tsv tsvector using 'simple' config) + trigram index.
agent_memory(id, shop_id, subject[seller|customer], subject_id, key, value, source, expires_at)
agent_runs(id, shop_id, agent, input_redacted, output, provider, model, latency_ms, fallback[none|provider|rules], checks jsonb, decision[auto|approval])
approvals(id, shop_id, agent_run_id, action, payload, status, decided_by)
audit_logs(id, shop_id, actor_type[user|agent|system], actor_id, action, entity, entity_id, diff jsonb) — UPDATE/DELETE/TRUNCATE revoked; only the security-definer function reset_demo_shop() may clear demo rows, and it logs itself.
rate_limits(key, window_start, count) — used by all limiters and the circuit breaker (serverless has no memory).
consents(customer_id, purpose, granted); data_requests(id, customer_id, type[export|delete], status)

## 5. FEATURES
Tier A (core):
1. Today screen — orders to confirm, payments to check, parcels to ship, low stock, approvals; 7/30-day sales chart.
2. Inbox — Facebook, Messenger, WhatsApp in one list; AI suggested reply; "Create order from chat"; shows 24h window state.
3. Orders — list + kanban, order detail with timeline, manual order, invoice/packing slip print view.
4. Products & stock — variants, codes, low-stock alerts, CSV import.
5. Payments — customer pays via private order link; TrxID text or bKash/Nagad screenshot (Gemini vision extracts TrxID and amount); rule matching against wallet_transactions.
6. Shipping — courier + zone fee (editable defaults: inside Dhaka ৳70, sub-Dhaka ৳100, outside ৳130), simulated booking and tracking, returns restock.
7. Public order page /o/[public_token] — summary, payment steps, TrxID/screenshot upload, tracking. Phone shown masked (01XXX-XXX789).
8. Post Studio — caption in Bangla/English/Banglish in brand voice, hashtags, price, CTA; edit and copy.
Tier B (after governance pages):
9. Live selling — simulated comment stream; claims hold stock for 15 min; confirmed claims become orders; end-of-live summary.
10. Customers — history, tags, risk score with reasons, consent, memory view.
11. Resellers — shared products with reseller price, reseller orders, commission ledger, payout approval.

## 6. THE DEMO (the showpiece — build this first and test it)
/demo-user opens a split screen: left, a phone mockup of the customer's Messenger/WhatsApp; right, Rina's Jhuri app. A step bar guides judges; every step also works by hand.
1. Customer sends: "apu SR-12 lal ta 1ta nibo. Rahima, 01৭১২৩৪৫৬৭৮, house 12 road 5 Mirpur 10 Dhaka".
2. Inbox shows extraction: product SR-12, variant red, qty 1, name Rahima, phone +8801712345678, district Dhaka, zone inside_dhaka — each field with a ✓ check. Seller taps "Create order".
3. Stock is reserved; the order link appears in the customer's chat (auto: within the 24h window).
4. Customer opens the link and uploads the seeded bKash screenshot; TrxID and amount are extracted and matched → payment verified (auto: exact match).
5. Order confirmed; Jhuri suggests Steadfast with a reason; seller taps "Book" → tracking number appears for both sides.
6. "Fast-forward time" button advances the clock: tracking moves to delivered; the thank-you message is sent only because consent exists.
7. Post Studio drafts a Bangla post for SR-12.
Seed a second scripted case where the TrxID amount mismatches → goes to Approvals.

## 7. AI DESIGN
Principle: the LLM reads and writes language; code decides money, stock and risk. Every agent run records its checks and whether it acted automatically.
Agents (prompt files in /lib/agents, Zod schemas, allow-listed tools):
- Orchestrator — routes events to the agents below and to deterministic services.
- Message Agent — ONE structured call returning language, intent and order fields.
- Reply Agent — drafts replies in the customer's language and brand voice using KB retrieval; cites sources.
- Payment Vision Agent — reads payment screenshots into {method, trx_id, amount, sender}.
- Content Agent — post captions and live-selling scripts.
- Insights Agent — explains the day's numbers in plain Bangla with 3 suggested actions.
Deterministic services: stock reservation (atomic `update variants set reserved_qty = reserved_qty + q where id = $1 and stock_qty - reserved_qty >= q`), payment matching, courier choice by zone/fee/past delivery rate, risk score.
Extraction pipeline: normalise Bangla digits ০-৯ → 0-9; regex phone (accept 01…, 8801…, +8801…; valid ^\+8801[3-9]\d{8}$) and TrxID (8–12 uppercase alphanumerics); replace phone/TrxID with tokens; mask house/flat numbers; then call the LLM. Confidence is computed from checks (code exists, variant in stock, phone valid, district known), never self-reported.
Rule-based fallback extractor: product-code regex, colour words (lal/red/লাল, kalo/black/কালো…), Banglish/Bangla quantity dictionary (ekta/1ta/১টা/duita/২টা…), district list. Used when all providers fail, so order capture never shows fake data.
Few-shot examples for the Message Agent: "PP", "dam koto apu?", "inbox e price den", "SR-12 lal ta 1ta nibo, Mirpur 10", "2ta lagbe, Cumilla delivery charge koto?", "bkash korsi apu", "apu parcel kobe pabo?", "cancel korte chai", "01৮১…", "ঠিকানা: বাসা ৭, রোড ৩, উত্তরা".
LLM router /lib/ai/router.ts: a 9-key pool loaded from all *_API_KEY_n env vars, with task-based routing:
- extraction/intent: Groq (fastest) → Gemini → OpenRouter → rule-based extractor
- replies, captions, insights (Bangla quality): Gemini → OpenRouter → Groq → clearly labelled sample
- payment screenshots: Gemini only → ask the customer to type the TrxID
- embeddings: Gemini only (same model, any key)
Within a provider, pick the healthy key with the lowest recent usage; on 429, timeout >8s or Zod-invalid output, try the next key, then the next provider. Per-key circuit breaker (3 failures → skip 60s), per-key usage counters and a per-shop daily AI cap, all stored in rate_limits. Log the key alias (e.g. groq#2), never the key. /admin AI monitor shows calls, latency, failures and fallbacks per key and per task. Tests mock providers, plus one live smoke test.
Memory: conversation summary (short-term); seller brand voice and policies; customer preferences (size, payment, language) with source and expiry, viewable and deletable.
Knowledge base: global docs (courier zones, bKash/Nagad steps, COD practice, return policy, Meta messaging rules) + shop docs (policy, FAQ). Embeddings precomputed by a local script into /supabase/seed/embeddings.json and committed; hybrid search = vector + 'simple' full-text + trigram, always filtered by shop_id.
Automations (shown on the order timeline): order intent → draft order → reserve → order link → payment match → confirm → courier suggestion. Unpaid 24h → reminder (template if outside window); 48h → release stock, cancel. Claims expire at expires_at. Timers resolve lazily on read plus a daily Vercel cron; the demo "fast-forward" shifts a per-shop clock offset.
Approval matrix — auto: suggested replies within window, draft orders, stock holds, order links, exact payment matches, courier booking for confirmed orders ≤৳10,000 with low risk. Needs approval: payment mismatch/duplicate, cancellation after confirm, refunds, payouts, orders >৳10,000, high-risk customers, marketing messages. Every decision is logged.
Risk score is a transparent formula (shop-level return rate, unreachable-phone count, address completeness, first-order COD value); the LLM only explains it. It advises, never blocks.

## 8. RESPONSIBLE AI & DATA SOVEREIGNTY
- PII minimisation as in the pipeline; agent_runs stores redacted input only.
- /security discloses that free-tier LLM providers may use inputs for training, which is why PII is stripped; production plan: paid tiers or self-hosted models under data-processing agreements.
- Data residency: document the Supabase region, a path to Bangladesh-hosted infrastructure, and that legal references must be verified (mark any unverified claim "to be verified").
- Consent gates marketing; customers can export or delete their data from the order page after a simulated OTP to the masked phone; deletion anonymises orders.
- Fairness test: two customers with identical history and different names/districts get identical risk scores.
- AI drafts are labelled until a human edits or sends them.

## 9. SECURITY
RLS on every table, tested with two users of different shops via the anon key. Zod on every route; Postgres-backed rate limits on public, OTP and AI endpoints; unguessable order tokens; uploads restricted to images ≤3MB. CSP with self + required hosts, style-src 'unsafe-inline' (documented tradeoff), plus HSTS and frame-ancestors none. Demo mode: /demo-user and /demo-admin sign into seeded demo accounts; demo shops reset daily via cron; the reset button works only for the signed-in demo admin; real tenants never appear.

## 10. PUBLIC ROUTES (no login; linked from landing page and footer)
/ landing · /app seller app · /demo-user · /demo-admin · /admin (platform console: shops, roles, AI monitor with fallback rates, approvals, demo reset; anonymous = read-only, demo data, PII masked) · /audit (filterable audit + AI decision log, masked, CSV export) · /architecture (Mermaid: system, agents, router, order flow, deployment; adapter honesty) · /data (data dictionary, ER diagram, PII flow, retention, anonymised sample download) · /security (STRIDE, RLS summary, role matrix, responsible-AI policy) · /presentation (8-slide product walkthrough) · /pitchdeck (10 slides; market figures labelled "estimate" unless sourced) · /docs (seller guide, admin guide, setup) · /prompt (renders /docs/MASTER_PROMPT.md; if absent, show a note) · /o/[public_token].
Presentation and pitch deck share one slide component (arrow keys, mobile swipe).

## 11. DESIGN
shadcn/ui components only, restyled with Jhuri tokens so it does not look like default shadcn.
- Tokens: brand deep green #14532D (navigation, primary buttons only); accent marigold #E8A317; warm paper background #FBF8F3; ink #1C1917. Status badges always pair icon + word: awaiting payment amber, confirmed teal, shipped blue, delivered emerald, returned red.
- Type: Hind Siliguri for Bangla, Inter for Latin; 16px body, 1.6 line-height; numbers in tabular figures.
- Character: order cards styled like paper receipts (dashed divider, order_no in mono); a simple woven-basket logo mark; empty states use the basket line icon with one helpful action.
- Avoid: gradients, glassmorphism, glow, emoji icons, sparkle decoration, buzzwords, stock people.
- Phone-first (360px): bottom nav Today, Inbox, Orders, Products, More; desktop sidebar. One primary action per screen, ≥44px targets, ≤3 taps for core tasks. bn/en toggle in header; ৳ with lakh grouping (1,00,000); Asia/Dhaka time. Skeletons, retryable errors, toasts, WCAG AA.

## 12. SEED (realistic, small)
Demo shops "Rina's Saree Ghor" (Dhaka) and "Ammu's Kitchen" (pitha and pickles, Chattogram); 25 products with variants; 60 customers; 30 conversations in Bangla/English/Banglish; 60 orders across all statuses over 30 days; wallet transactions incl. one mismatch and one reused TrxID; 2 seeded payment screenshots (generated images); 3 resellers; 1 finished live session; 50 agent_runs; 50 audit entries; KB docs with embeddings; demo users: owner, staff, reseller, platform admin. Dashboard metrics come from formulas: capture rate = orders from chats ÷ order-intent conversations; minutes saved = auto-extracted orders × 3 + auto-matched payments × 2.

## 13. BUILD ORDER
1. Foundation: scaffold, tokens, i18n, schema + RLS + seed, auth, demo mode, layout, landing. Deploy to Vercel and confirm the URL.
2. Demo path: inbox, extraction pipeline + rule fallback, orders, stock, public order page, payments + vision, shipping, split-screen demo (Section 6).
3. Governance: every Section 10 route, audit wiring, approvals, README.
4. AI depth: router, Reply/Content/Insights agents, memory, KB, automations, Post Studio.
5. Tier B: live selling, customers + risk, resellers.
6. Hardening: Vitest (extraction, phone normaliser, payment matcher, stock race, risk fairness, router fallback); Playwright (`npx playwright install chromium`) visiting every public route and running the demo script; fix, redeploy, push.

## 14. DONE (report pass/fail honestly; never claim unverified items)
- Every Section 10 route returns 200 logged-out on production.
- Demo script passes end to end, including with all LLM providers disabled.
- Cross-shop RLS test passes; audit rows cannot be updated.
- Two simultaneous claims on the last item: exactly one succeeds.
- No raw phone/TrxID in agent_runs.
Finish by printing the production URL, GitHub URL, public routes and any failed items.
