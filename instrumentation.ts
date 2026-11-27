/**
 * Boot the database once per server process, outside any request. Embedded PGlite must not be
 * initialised inside a React render (Next's request-scoped fetch breaks its WASM loading).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation-node");
  }
}
