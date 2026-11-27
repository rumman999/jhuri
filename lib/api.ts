import "server-only";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import type { ZodType } from "zod";
import { asService } from "@/lib/db";
import { UserError } from "@/lib/services/core";

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ ok: true, data }, init);
}

export function fail(message: string, status = 400, code = "bad_request") {
  return NextResponse.json({ ok: false, error: message, code }, { status });
}

export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new UserError("Invalid JSON body");
  }
  const r = schema.safeParse(raw);
  if (!r.success) throw new UserError(r.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  return r.data;
}

/** Wraps a route handler: UserError → 4xx JSON, anything else → logged 500 without internals. */
export function handle(fn: (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>) {
  return async (req: Request, ctx: { params: Promise<Record<string, string>> }) => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof UserError) return fail(e.message, e.code === "not_found" ? 404 : e.code === "rate_limited" ? 429 : e.code === "forbidden" ? 403 : 400, e.code);
      console.error("[api]", e);
      return fail("Something went wrong. Please try again.", 500, "internal");
    }
  };
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "local").trim();
}

/** Postgres-backed fixed-window limiter (serverless has no shared memory). */
export async function rateLimit(bucket: string, max: number, windowSeconds: number) {
  const key = `rl:${bucket}:${await clientIp()}`;
  const [r] = await asService((tx) => tx.query<{ n: number }>("select app.hit($1, $2) n", [key, windowSeconds]));
  if (r.n > max) throw new UserError("Too many requests. Please wait a moment.", "rate_limited");
}
