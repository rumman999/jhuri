// Database backends. Kept free of "server-only" so scripts and tests can import it.
import fs from "node:fs";
import path from "node:path";

export type Row = Record<string, unknown>;

export interface Tx {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}

export interface Claims {
  role: "authenticated";
  sub: string;
}

export interface Backend {
  kind: "supabase" | "pglite";
  transaction<T>(fn: (tx: Tx) => Promise<T>, claims: Claims | null): Promise<T>;
  close(): Promise<void>;
}

const ROOT = process.cwd();

export function migrationFiles(): string[] {
  const dir = path.join(ROOT, "supabase", "migrations");
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => path.join(dir, f));
}

async function applyClaims(q: (s: string, p?: unknown[]) => Promise<unknown>, claims: Claims | null) {
  if (!claims) return;
  // one round trip: claims + role (set_config('role', …, true) is equivalent to SET LOCAL ROLE)
  await q("select set_config('request.jwt.claims', $1, true), set_config('role', $2, true)", [
    JSON.stringify({ sub: claims.sub, role: claims.role }),
    claims.role,
  ]);
}

async function createPostgres(url: string): Promise<Backend> {
  const { default: postgres } = await import("postgres");
  const sql = postgres(url, {
    prepare: false, // Supabase transaction pooler
    max: 3,
    idle_timeout: 20,
    types: {
      bigint: { to: 20, from: [20], parse: (v: string) => Number(v), serialize: (v: number) => String(v) },
      // callers pass jsonb params as JSON text (PGlite-compatible); don't JSON.stringify them twice
      json: { to: 114, from: [114], parse: (v: string) => JSON.parse(v), serialize: (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v)) },
      jsonb: { to: 3802, from: [3802], parse: (v: string) => JSON.parse(v), serialize: (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v)) },
    },
  });
  return {
    kind: "supabase",
    async transaction(fn, claims) {
      return (await sql.begin(async (t) => {
        const q = async <T>(s: string, p: unknown[] = []) =>
          (await t.unsafe(s, p as never[])) as unknown as T[];
        await applyClaims(q, claims);
        return fn({ query: q });
      })) as never;
    },
    close: () => sql.end(),
  };
}

export async function createPglite(dataDir?: string): Promise<Backend & { fresh: boolean }> {
  const { PGlite, types } = await import("@electric-sql/pglite");
  const { vector } = await import("@electric-sql/pglite-pgvector");
  const { pg_trgm } = await import("@electric-sql/pglite/contrib/pg_trgm");
  const fresh = !dataDir || !fs.existsSync(path.join(dataDir, "PG_VERSION"));
  const db = await PGlite.create({
    dataDir,
    extensions: { vector, pg_trgm },
    parsers: { [types.INT8]: (v: string) => Number(v) },
  });
  if (fresh) {
    await db.exec(fs.readFileSync(path.join(ROOT, "supabase", "local", "00_supabase_shim.sql"), "utf8"));
    for (const f of migrationFiles()) await db.exec(fs.readFileSync(f, "utf8"));
  }
  // PGlite is a single connection: queue transactions explicitly so concurrent renders never interleave.
  let queue: Promise<unknown> = Promise.resolve();
  return {
    kind: "pglite",
    fresh,
    transaction(fn, claims) {
      const run = queue.then(() =>
        db.transaction(async (t) => {
          const q = async <T>(s: string, p: unknown[] = []) => (await t.query(s, p)).rows as T[];
          await applyClaims(q, claims);
          return fn({ query: q });
        }),
      );
      queue = run.catch(() => undefined);
      return run;
    },
    close: () => db.close(),
  };
}

/**
 * Supabase Postgres when SUPABASE_DB_URL is set; otherwise an embedded PGlite database
 * running the same migrations (persisted in .data/ locally, in-memory on serverless).
 */
export async function createDbBackend(): Promise<Backend> {
  const url = process.env.SUPABASE_DB_URL;
  if (url) return createPostgres(url);
  const dataDir = process.env.VERCEL ? undefined : path.join(ROOT, ".data", "pglite");
  if (dataDir) fs.mkdirSync(path.dirname(dataDir), { recursive: true });
  const be = await createPglite(dataDir);
  if (be.fresh) {
    const { seedAll } = await import("../seed/seed");
    await seedAll(be);
  }
  return be;
}
