import { createDbBackend, type Backend } from "./backend";

const g = globalThis as unknown as { __jhuriDb?: Promise<Backend> };

export function getBackend(): Promise<Backend> {
  g.__jhuriDb ??= createDbBackend().catch((e) => {
    g.__jhuriDb = undefined;
    throw e;
  });
  return g.__jhuriDb;
}

export async function warmUp() {
  const t = Date.now();
  const be = await getBackend();
  console.log(`[db] ${be.kind} ready in ${Date.now() - t}ms`);
}
