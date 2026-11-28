# Decisions log

Defaults chosen while building Jhuri without stopping to ask. Newest last.

| # | Decision | Why |
|---|----------|-----|
| 1 | `zeroshot/` is its own git repository (`git init`), not part of the parent `cloudBangla` repo. | The parent repo holds an unrelated Vite app with pending deletions; committing there would mix histories. |
| 2 | Data access goes through one SQL layer (`lib/db`): **postgres.js → Supabase** when `SUPABASE_DB_URL` is set, otherwise **embedded PGlite** running the same migrations (+ a tiny local shim for `auth.uid()` and roles). | Supabase credentials were not provided and Docker is unavailable. Every request runs `set local role authenticated` + `request.jwt.claims`, exactly how Supabase evaluates RLS, so the same policies are enforced and tested in both modes. |
| 3 | Auth: Supabase Auth when configured; otherwise HMAC-signed session cookies against `auth.users` (scrypt hashes). | Same reason as #2. The app only depends on `currentUserId()`. |
| 4 | Model IDs were missing from `.env.local`; chosen from each provider's live model list (not invented): `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_EMBED_MODEL=gemini-embedding-001`, `GROQ_MODEL=openai/gpt-oss-20b`, `OPENROUTER_MODEL=nvidia/nemotron-3.5-lightning:free`. | `gemini-2.5-flash` is closed to new users; `gemini-3.5-flash` timed out (>30s); the lite model read the demo screenshot exactly in ~3s and writes good Bangla. Two `gemma-4` free models on OpenRouter were rate-limited upstream. |
| 5 | Gemini generation uses the **Interactions API** (`/v1beta/interactions`) with `thinking_level: minimal`. | These accounts return 404 on `generateContent` for every generation model; embeddings still use `embedContent` with `outputDimensionality=768`. |
| 6 | Every business table carries `shop_id` (including variants, order_items, payments, messages…). | Uniform, auditable RLS policies (`app.has_role(shop_id, …)`) with no joins in policies. |
| 7 | Owner-only `shop_settings`; members read fees/clock through `shop_runtime()` (security definer). | "Staff cannot see settings" while operations still need delivery fees and the demo clock. |
| 8 | Audit log immutability is enforced by a trigger (not only revoked grants): UPDATE always fails, DELETE/TRUNCATE only inside `reset_demo_shop()`. | Revokes do not bind the table owner; the trigger does. |
| 9 | Seeded `agent_runs` carry `is_seed=true` and `model='(seeded)'`; the AI monitor separates them from live calls. | "No fake data presented as real." |
| 10 | Demo payment screenshots are generated with PIL, grey header, and marked "SIMULATED DEMO RECEIPT / not a real transaction". | Must not imitate a real bKash receipt. |
| 11 | Seller taps "Create order" after extraction (one tap) rather than orders being created silently. | Section 6 asks for the tap; the seller stays in control. Draft creation, stock hold and order link are then automatic. |
| 12 | `orders_count` on customers counts delivered orders; risk "first order" = no delivered orders yet. | Consistent definition across seed and services. |
| 13 | CSP uses a per-request nonce + `strict-dynamic` for scripts; `style-src 'unsafe-inline'`. | Next.js applies the nonce to its scripts; Recharts/Mermaid/next-font inject inline styles (documented on /security). |
| 14 | PGlite transactions are serialised with an explicit queue and the backend is a `globalThis` singleton. | Next dev loads modules in several bundles; two PGlite instances on one data dir crashed (`ArrayBuffer is not detachable`). |
| 15 | The database boots in `instrumentation.ts` (Node runtime only), never inside a render. | Initialising PGlite inside a React Server Component render crashed (`ArrayBuffer is not detachable`). |
| 16 | The demo's "AI providers off" switch is a demo-only API route setting an HttpOnly cookie, honoured only for demo shops. | Lets judges prove the rule fallbacks without a session race; real tenants are unaffected. |
| 17 | Each demo run creates a fresh scripted WhatsApp conversation and "rewinds" the scripted bKash receipt (CK72HZ9QW4). | The screenshot's TrxID is fixed; without the rewind the second run would correctly be flagged as a duplicate. |
| 18 | Deployed to Vercel (functions pinned to `hnd1`) on a Supabase project in `ap-northeast-1` (Tokyo). Migrations applied with `supabase db push --db-url` (session pooler, port 5432). | Keeps the function next to the database; Singapore would be closer to users if the project is ever recreated. |
| 19 | react-hook-form and TanStack Table are installed but forms/tables use plain controlled inputs and semantic tables. | Small forms and lists did not need them; noted rather than added for show. |
| 20 | postgres.js `json`/`jsonb` serializers pass strings through unchanged. | Callers send JSON text (PGlite-compatible); postgres.js was double-encoding it into JSON string scalars on Supabase. Found only in production; demo shops were reset and re-seeded. |
| 21 | `NEXT_PUBLIC_SUPABASE_ANON_KEY` is stored on Vercel as a public config value. | The anon key is public by design; RLS protects the data (verified via the anon key). |
