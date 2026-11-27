// Thin HTTP adapters for each LLM provider. No SDKs: fewer dependencies, explicit timeouts.

export type Provider = "groq" | "gemini" | "openrouter";

export interface ApiKey {
  provider: Provider;
  alias: string; // e.g. "groq#2" — logged; the key itself never is
  key: string;
}

export interface CallInput {
  system: string;
  prompt: string;
  images?: Array<{ mime: string; data: string }>; // base64
  json: boolean;
  temperature?: number;
}

export class ProviderError extends Error {
  constructor(public code: "rate_limited" | "timeout" | "http" | "empty" | "invalid", message: string) {
    super(message);
  }
}

export function loadKeyPool(env: NodeJS.ProcessEnv = process.env): ApiKey[] {
  const pool: ApiKey[] = [];
  const names: Record<Provider, string> = { gemini: "GEMINI", groq: "GROQ", openrouter: "OPENROUTER" };
  for (const p of Object.keys(names) as Provider[]) {
    for (let i = 1; i <= 9; i++) {
      const key = env[`${names[p]}_API_KEY_${i}`];
      if (key) pool.push({ provider: p, alias: `${p}#${i}`, key });
    }
  }
  return pool;
}

export function modelFor(p: Provider, env: NodeJS.ProcessEnv = process.env): string | undefined {
  return { gemini: env.GEMINI_MODEL, groq: env.GROQ_MODEL, openrouter: env.OPENROUTER_MODEL }[p] || undefined;
}

async function http(url: string, init: RequestInit, timeoutMs: number): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (res.status === 429) throw new ProviderError("rate_limited", "429");
    if (!res.ok) throw new ProviderError("http", `HTTP ${res.status}`);
    return await res.json();
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    if ((e as Error).name === "AbortError") throw new ProviderError("timeout", `timeout >${timeoutMs}ms`);
    throw new ProviderError("http", (e as Error).message);
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini(k: ApiKey, model: string, input: CallInput, timeoutMs: number): Promise<string> {
  // These accounts serve generation through the Interactions API (generateContent returns 404).
  const parts = input.images?.length
    ? [{ type: "text", text: input.prompt }, ...input.images.map((im) => ({ type: "image", mime_type: im.mime, data: im.data }))]
    : input.prompt;
  const body = {
    model,
    system_instruction: input.system,
    input: parts,
    generation_config: { thinking_level: "minimal", temperature: input.temperature ?? 0.3 },
  };
  const d = (await http(
    "https://generativelanguage.googleapis.com/v1beta/interactions",
    { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": k.key }, body: JSON.stringify(body) },
    timeoutMs,
  )) as { steps?: Array<{ type: string; content?: Array<{ text?: string }> }> };
  const text = (d.steps ?? [])
    .filter((s) => s.type === "model_output")
    .flatMap((s) => s.content ?? [])
    .map((c) => c.text ?? "")
    .join("")
    .trim();
  if (!text) throw new ProviderError("empty", "empty output");
  return text;
}

async function callOpenAICompatible(url: string, k: ApiKey, model: string, input: CallInput, timeoutMs: number): Promise<string> {
  const body: Record<string, unknown> = {
    model,
    temperature: input.temperature ?? 0.3,
    messages: [
      { role: "system", content: input.system },
      { role: "user", content: input.prompt },
    ],
  };
  if (input.json && k.provider === "groq") body.response_format = { type: "json_object" };
  if (k.provider === "groq" && model.startsWith("openai/gpt-oss")) body.reasoning_effort = "low";
  const d = (await http(
    url,
    { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${k.key}` }, body: JSON.stringify(body) },
    timeoutMs,
  )) as { choices?: Array<{ message?: { content?: string } }> };
  const text = d.choices?.[0]?.message?.content?.trim();
  if (!text) throw new ProviderError("empty", "empty output");
  return text;
}

export async function callProvider(k: ApiKey, model: string, input: CallInput, timeoutMs: number): Promise<string> {
  if (k.provider === "gemini") return callGemini(k, model, input, timeoutMs);
  if (input.images?.length) throw new ProviderError("invalid", "vision not supported on this provider");
  const url = k.provider === "groq" ? "https://api.groq.com/openai/v1/chat/completions" : "https://openrouter.ai/api/v1/chat/completions";
  return callOpenAICompatible(url, k, model, input, timeoutMs);
}

export async function embedText(k: ApiKey, model: string, text: string, timeoutMs = 8000): Promise<number[]> {
  const d = (await http(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:embedContent`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": k.key },
      body: JSON.stringify({ content: { parts: [{ text }] }, outputDimensionality: 768 }),
    },
    timeoutMs,
  )) as { embedding?: { values?: number[] } };
  const v = d.embedding?.values;
  if (!v || v.length !== 768) throw new ProviderError("invalid", "bad embedding");
  return v;
}

/** Pulls a JSON object out of model text (handles ```json fences and chatter). */
export function parseJsonLoose(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const s = fenced ? fenced[1] : text;
  const a = s.indexOf("{");
  const b = s.lastIndexOf("}");
  if (a < 0 || b <= a) throw new ProviderError("invalid", "no JSON object");
  return JSON.parse(s.slice(a, b + 1));
}
