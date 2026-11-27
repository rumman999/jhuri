import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname),
      "server-only": path.resolve(__dirname, "tests/server-only-stub.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false,
    // in-memory PGlite (VERCEL=1 path), providers off unless a test opts in
    env: { VERCEL: "1", AI_PROVIDERS_DISABLED: "true", DEMO_MODE: "true", SUPABASE_DB_URL: "" },
  },
});
