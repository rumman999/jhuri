# Jhuri · ঝুড়ি

**Your shop's AI helper for Facebook and WhatsApp selling.** Jhuri turns chats from Facebook comments, Messenger and WhatsApp into orders that are paid, packed, shipped and tracked — for Bangladeshi home-based sellers. AI handles language; code handles money and stock; the seller stays in control.

> Channels (Facebook, Messenger, WhatsApp), wallets (bKash, Nagad) and couriers (Pathao, Steadfast, RedX) run on typed adapters over a simulator that follows each platform's rules. Live APIs are swap-in; no live integration is claimed.

## Try it

| Route | What |
|---|---|
| `/demo-user` | Split-screen demo: customer's WhatsApp ↔ Rina's app, with a step bar. Works with AI providers switched off. |
| `/app` | Seller app (Today, Inbox, Orders, Products, Payments, Approvals, Post Studio, Live, Customers, Resellers, Settings) |
| `/o/[token]` | Customer's private order page: pay by TrxID or screenshot, track, export/delete data |
| `/admin`, `/demo-admin` | Platform console: shops, roles, AI monitor, approvals, demo reset |
| `/audit` | Audit log + AI decision log, filterable, CSV |
| `/architecture`, `/data`, `/security` | Diagrams, data dictionary, STRIDE, RLS, responsible-AI policy |
| `/presentation`, `/pitchdeck`, `/docs`, `/prompt` | Walkthrough, pitch, guides, the master prompt |

Demo accounts (public by design): `rina@demo.jhuri.app`, `staff@demo.jhuri.app`, `reseller@demo.jhuri.app`, `admin@demo.jhuri.app` — password `jhuri-demo-2026` (or `DEMO_PASSWORD`).

## How it works

- **Extraction pipeline:** Bangla digits → Latin; regex for phones (`^\+8801[3-9]\d{8}$`) and TrxIDs; phones/TrxIDs/house numbers replaced with tokens; one structured LLM call (Zod-validated); tokens restored on our server; confidence computed from checks (code exists, variant in stock, phone valid, district known). Rule-based extractor when every provider fails.
- **LLM router** (`lib/ai/router.ts`): 9-key pool across Gemini, Groq and OpenRouter; task-based provider order; least-used healthy key; next key/provider on 429, >8 s timeout or invalid output; per-key circuit breaker, usage counters and per-shop daily cap stored in Postgres (`rate_limits`). Key aliases are logged, never keys.
- **Deterministic services:** atomic stock reservation, payment matching (exact TrxID + amount auto-verifies; mismatch/duplicate → Approvals), courier choice by zone/fee/past delivery rate, transparent risk score.
- **Tenancy:** every business table has `shop_id`; RLS on every table; requests run as `authenticated` with JWT claims, exactly as Supabase evaluates RLS. Audit log is append-only by trigger.
- **Knowledge base:** global + shop docs; embeddings precomputed (`supabase/seed/embeddings.json`); hybrid search = pgvector + `simple` full-text + trigram, filtered by shop.

## Run locally

```bash
npm install
cp .env.example .env.local   # add LLM keys + model IDs
npm run dev                  # no Supabase? an embedded PGlite DB boots with the same migrations + seed in .data/
npm test                     # Vitest: unit + integration (in-memory DB, providers mocked)
npx playwright test          # e2e against http://localhost:3100 (E2E_BASE_URL to override)
```

### With Supabase

```bash
npx supabase link --project-ref <ref>
npx supabase db push          # applies supabase/migrations
# create a private Storage bucket named "uploads"
npm run seed                  # auth users via service role + demo data
```

### Deploy (Vercel)

```bash
vercel link
for k in NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY SUPABASE_SERVICE_ROLE_KEY SUPABASE_DB_URL \
  GEMINI_API_KEY_1 GEMINI_API_KEY_2 GEMINI_API_KEY_3 GEMINI_MODEL GEMINI_EMBED_MODEL \
  GROQ_API_KEY_1 GROQ_API_KEY_2 GROQ_API_KEY_3 GROQ_MODEL \
  OPENROUTER_API_KEY_1 OPENROUTER_API_KEY_2 OPENROUTER_API_KEY_3 OPENROUTER_MODEL DEMO_MODE SESSION_SECRET CRON_SECRET; do
  vercel env add $k production < <(grep "^$k=" .env.local | cut -d= -f2-); done
vercel --prod
```

Without Supabase variables the deployment runs on in-memory PGlite (seeded at cold start): fine for a demo, not durable.

## Repository map

```
app/                 routes (seller app under app/app, public pages, API routes)
components/jhuri/    product components (receipt cards, extraction panel, order view, slides, mermaid)
lib/ai/              providers + router        lib/agents/   prompts, Message/Reply/Vision/Content/Insights agents
lib/domain/          pure logic (phone, redaction, rules extractor, decisions)
lib/services/        orders, payments, shipping, channels, timers
lib/db/              postgres.js (Supabase) or PGlite backend, RLS-scoped transactions
supabase/migrations  schema, RLS, functions     lib/seed/  deterministic demo seed + KB
tests/, e2e/         Vitest and Playwright       docs/      DECISIONS.md, MASTER_PROMPT.md
```

See `docs/DECISIONS.md` for every default chosen during the build, and [`docs/conversation/`](docs/conversation/README.md) for every prompt given to Claude Code and its replies.
