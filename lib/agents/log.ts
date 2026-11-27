import "server-only";
import type { Attempt } from "@/lib/ai/router";
import { asService } from "@/lib/db";
import { scrubForLog } from "@/lib/domain/redact";

export interface Check {
  name: string;
  ok: boolean;
  detail?: string;
}

export interface RunLog {
  shopId: string | null;
  agent: string;
  task: string;
  inputRedacted: string;
  output: unknown;
  provider?: string | null;
  model?: string | null;
  keyAlias?: string | null;
  latencyMs?: number;
  fallback: "none" | "provider" | "rules";
  attempts?: Attempt[];
  checks?: Check[];
  decision: "auto" | "approval" | "none";
}

/** Records an agent run. Input is scrubbed again as defence in depth: no raw phone/TrxID is ever stored. */
export async function logRun(r: RunLog): Promise<string> {
  const [row] = await asService((tx) =>
    tx.query<{ id: string }>(
      `insert into agent_runs (shop_id, agent, task, input_redacted, output, provider, model, key_alias, latency_ms, fallback, attempts, checks, decision)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
      [
        r.shopId, r.agent, r.task, scrubForLog(r.inputRedacted).slice(0, 2000),
        scrubForLog(JSON.stringify(r.output ?? null)),
        r.provider ?? (r.fallback === "rules" ? "rules" : null), r.model ?? null, r.keyAlias ?? null, r.latencyMs ?? 0,
        r.fallback, JSON.stringify(r.attempts ?? []), JSON.stringify(r.checks ?? []), r.decision,
      ],
    ),
  );
  return row.id;
}
