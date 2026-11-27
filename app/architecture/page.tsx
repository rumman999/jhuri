import { Mermaid } from "@/components/jhuri/mermaid";
import { PublicPage, Section } from "@/components/jhuri/public-shell";
import { dbKind } from "@/lib/db";

export const metadata = { title: "Architecture" };
export const dynamic = "force-dynamic";

const SYSTEM = `flowchart LR
  subgraph Customer
    FB[Facebook comments]:::ch
    MS[Messenger]:::ch
    WA[WhatsApp]:::ch
    OL[Private order link /o/token]
  end
  subgraph Adapters["Channel & payment adapters (simulator today)"]
    CA[Messaging adapter\\n24h window rules]
    PA[bKash / Nagad adapter]
    CO[Pathao / Steadfast / RedX adapter]
  end
  subgraph App["Next.js 15 on Vercel"]
    ORC[Orchestrator]
    AG[Agents: Message, Reply,\\nPayment Vision, Content, Insights]
    SV[Deterministic services:\\nstock, payments, courier, risk]
    RT[LLM router\\n9-key pool]
    UI[Seller app · Admin · Public pages]
  end
  subgraph Data["Supabase (Postgres + RLS)"]
    PG[(Postgres\\npgvector + pg_trgm)]
    ST[(Storage: screenshots)]
    AU[(Auth)]
  end
  FB & MS & WA --> CA --> ORC
  OL --> SV
  ORC --> AG --> RT
  RT --> G[Gemini] & Q[Groq] & O[OpenRouter]
  ORC --> SV --> PG
  PA --> SV
  SV --> CO
  UI --> PG
  AG -. redacted text only .-> RT
  classDef ch fill:#FBF0D6,stroke:#E8A317`;

const AGENTS = `flowchart TB
  E[Event: message / screenshot / timer] --> O{Orchestrator}
  O -->|chat message| M[Message Agent\\none structured call]
  M --> C{Code checks:\\ncode exists · variant in stock\\nphone valid · district known}
  C -->|confidence from checks| D[Draft order + stock hold]
  O -->|reply needed| R[Reply Agent\\nKB retrieval, cites sources]
  O -->|payment screenshot| V[Payment Vision Agent]
  V --> PM[Payment matcher\\nTrxID + exact amount]
  PM -->|exact| AUTO[Confirm automatically]
  PM -->|mismatch / duplicate| APR[Approvals]
  O -->|post / live| CT[Content Agent]
  O -->|daily| IN[Insights Agent\\nexplains numbers code computed]
  D & AUTO & APR --> LOG[(agent_runs + audit_logs)]`;

const ROUTER = `flowchart LR
  T[Task] --> X{Route}
  X -->|extraction / intent| G1[Groq] --> G2[Gemini] --> G3[OpenRouter] --> RB[Rule-based extractor]
  X -->|replies, captions, insights| W1[Gemini] --> W2[OpenRouter] --> W3[Groq] --> SM[Labelled template / sample]
  X -->|payment screenshot| V1[Gemini only] --> ASK[Ask customer to type TrxID]
  X -->|embeddings| EM[Gemini, any key]
  subgraph Per key
    K[Pick healthy key with lowest recent usage] --> F{429 · timeout >8s · Zod-invalid}
    F -->|yes| NEXT[next key, then next provider]
    F -->|3 failures| CB[circuit open 60s]
  end`;

const ORDER = `stateDiagram-v2
  [*] --> draft
  draft --> awaiting_payment: prepaid / COD advance
  draft --> confirmed: COD without advance
  awaiting_payment --> confirmed: payment matched
  confirmed --> packed
  packed --> shipped: courier booked
  confirmed --> shipped: courier booked
  shipped --> delivered
  shipped --> returned: restock
  draft --> cancelled
  awaiting_payment --> cancelled: unpaid 48h
  confirmed --> cancelled: needs approval
  packed --> cancelled: needs approval`;

const DEPLOY = `flowchart LR
  GH[GitHub repo] -->|push| VC[Vercel build]
  VC --> FN[Serverless functions\\nNode runtime]
  VC --> CDN[Static assets]
  FN -->|pooler :6543| SB[(Supabase Postgres)]
  FN --> LLM[Gemini · Groq · OpenRouter]
  CRON[Vercel Cron daily] --> FN
  FN -. no Supabase configured .-> PGL[(Embedded PGlite\\nin-memory, demo only)]`;

export default async function ArchitecturePage() {
  const kind = await dbKind();
  return (
    <PublicPage wide title="Architecture" intro="How Jhuri turns chats into paid, shipped orders — and where AI is and is not allowed to decide.">
      <Section title="What is real and what is simulated">
        <ul>
          <li><strong>Real:</strong> the web app, Postgres schema with row-level security, LLM calls to Gemini, Groq and OpenRouter (with fallbacks), embeddings and hybrid search, the audit log, risk formula, payment matcher and stock reservation.</li>
          <li><strong>Simulated:</strong> Facebook, Messenger, WhatsApp, bKash, Nagad, Pathao, Steadfast and RedX. Each is a typed adapter over a simulator that follows the platform&apos;s rules (for example the 24-hour messaging window). Live APIs are swap-in adapters; no live integration is claimed.</li>
          <li><strong>This deployment&apos;s database:</strong> {kind === "supabase" ? "Supabase Postgres." : "embedded PGlite running the same migrations (Supabase credentials were not configured). Data is not durable on serverless."}</li>
        </ul>
      </Section>
      <Mermaid title="System" chart={SYSTEM} />
      <Mermaid title="Agents and deterministic services" chart={AGENTS} />
      <Mermaid title="LLM router" chart={ROUTER} />
      <Mermaid title="Order flow" chart={ORDER} />
      <Mermaid title="Deployment" chart={DEPLOY} />
      <Section title="Design principles">
        <ul>
          <li>The LLM reads and writes language. Code decides money, stock and risk.</li>
          <li>Confidence is computed from checks (code exists, variant in stock, phone valid, district known), never self-reported by a model.</li>
          <li>Phones, TrxIDs and house numbers are replaced with tokens before any text leaves the server.</li>
          <li>Every agent run records provider, key alias (never the key), latency, fallback, checks and whether it acted automatically.</li>
          <li>Timers (reminders, cancellations, claim expiry, tracking) resolve lazily on read and in a daily cron; serverless keeps no state in memory.</li>
        </ul>
      </Section>
    </PublicPage>
  );
}
