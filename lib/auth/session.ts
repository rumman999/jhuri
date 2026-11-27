import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { asService } from "@/lib/db";

export const supabaseAuthEnabled = () =>
  !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY && process.env.SUPABASE_DB_URL);

const COOKIE = "jh_session";
const MAX_AGE = 60 * 60 * 24 * 7;

let secretCache: string | null = null;
function secret(): string {
  if (secretCache) return secretCache;
  const env = process.env.SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (env) return (secretCache = env);
  const f = path.join(process.cwd(), ".data", "session-secret");
  try {
    secretCache = fs.readFileSync(f, "utf8").trim();
  } catch {
    secretCache = crypto.randomBytes(32).toString("hex");
    try {
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, secretCache, { mode: 0o600 });
    } catch {
      /* read-only FS (serverless): per-instance secret */
    }
  }
  return secretCache;
}

function sign(payload: string) {
  return crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
}

async function supabaseServer() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          /* called from a Server Component: middleware-less refresh is fine */
        }
      },
    },
  });
}

export async function currentUserId(): Promise<string | null> {
  if (supabaseAuthEnabled()) {
    const sb = await supabaseServer();
    const { data } = await sb.auth.getUser();
    return data.user?.id ?? null;
  }
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [body, sig] = raw.split(".");
  if (!body || !sig) return null;
  const expected = sign(body);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const [uid, exp] = Buffer.from(body, "base64url").toString().split("|");
  if (!uid || Number(exp) < Date.now() / 1000) return null;
  return uid;
}

function verifyScrypt(pw: string, stored: string): boolean {
  const [alg, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const got = crypto.scryptSync(pw, salt, 32);
  const want = Buffer.from(hash, "hex");
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

export async function signIn(email: string, password: string): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  if (supabaseAuthEnabled()) {
    const sb = await supabaseServer();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error || !data.user) return { ok: false, error: error?.message ?? "Sign-in failed" };
    return { ok: true, userId: data.user.id };
  }
  const rows = await asService((tx) =>
    tx.query<{ id: string; encrypted_password: string }>("select id, encrypted_password from auth.users where lower(email) = lower($1)", [email]),
  );
  const u = rows[0];
  if (!u || !verifyScrypt(password, u.encrypted_password)) return { ok: false, error: "Wrong email or password" };
  const body = Buffer.from(`${u.id}|${Math.floor(Date.now() / 1000) + MAX_AGE}`).toString("base64url");
  (await cookies()).set(COOKIE, `${body}.${sign(body)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
  return { ok: true, userId: u.id };
}

export async function signOut() {
  if (supabaseAuthEnabled()) {
    const sb = await supabaseServer();
    await sb.auth.signOut();
  }
  const store = await cookies();
  store.delete(COOKIE);
  store.delete("jh_shop");
}
