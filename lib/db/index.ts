import "server-only";
import type { Tx } from "./backend";
import { getBackend } from "./warm";

export type { Tx } from "./backend";

const backend = getBackend;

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
