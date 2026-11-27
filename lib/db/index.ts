import "server-only";
import { createDbBackend, type Backend, type Tx } from "./backend";

export type { Tx } from "./backend";

// One backend per process, even when Next loads this module in several bundles (route handlers vs RSC).
const g = globalThis as unknown as { __jhuriDb?: Promise<Backend> };

function backend(): Promise<Backend> {
  g.__jhuriDb ??= createDbBackend().catch((e) => {
    g.__jhuriDb = undefined;
    throw e;
  });
  return g.__jhuriDb;
}

/** Runs fn in a transaction as an authenticated user: Postgres RLS decides what is visible. */
export async function asUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return (await backend()).transaction(fn, { role: "authenticated", sub: userId });
}

/** Runs fn with the service role (bypasses RLS). Only for server-side system work. */
export async function asService<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return (await backend()).transaction(fn, null);
}

export async function dbKind(): Promise<"supabase" | "pglite"> {
  return (await backend()).kind;
}
