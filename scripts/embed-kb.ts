/** Precomputes KB chunk embeddings (Gemini, 768 dims) into supabase/seed/embeddings.json. */
import fs from "node:fs";
import path from "node:path";
import { config } from "dotenv";
import { embedText, loadKeyPool } from "../lib/ai/providers";
import { chunkDoc, KB_DOCS } from "../lib/seed/kb";
import { chunkKey } from "../lib/seed/seed";

config({ path: ".env.local" });

async function main() {
  const model = process.env.GEMINI_EMBED_MODEL;
  const keys = loadKeyPool().filter((k) => k.provider === "gemini");
  if (!model || !keys.length) throw new Error("GEMINI_EMBED_MODEL and at least one GEMINI_API_KEY_n are required");
  const out = path.join(process.cwd(), "supabase", "seed", "embeddings.json");
  const existing: Record<string, number[]> = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, "utf8")) : {};
  const chunks = KB_DOCS.flatMap((d) => chunkDoc(d.body));
  let i = 0, made = 0;
  for (const c of chunks) {
    const k = chunkKey(c);
    if (existing[k]) continue;
    let v: number[] | null = null;
    for (let attempt = 0; attempt < keys.length * 2 && !v; attempt++) {
      try { v = await embedText(keys[i++ % keys.length], model, c); } catch (e) { console.warn("retrying:", (e as Error).message); }
    }
    if (!v) throw new Error("embedding failed on every key");
    existing[k] = v.map((x) => Math.round(x * 1e6) / 1e6);
    made++;
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(existing));
  console.log(`${chunks.length} chunks, ${made} new embeddings → ${out}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
