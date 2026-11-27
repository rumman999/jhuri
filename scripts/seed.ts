/**
 * Seeds a Supabase project: creates demo auth users with the service role, then inserts demo data.
 * Usage: npm run seed   (needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_DB_URL)
 * Without SUPABASE_DB_URL the app seeds its embedded PGlite database automatically on first boot.
 */
import "dotenv/config";
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { createDbBackend } from "../lib/db/backend";
import { DEMO_PASSWORD, DEMO_USERS } from "../lib/seed/constants";
import { seedAll } from "../lib/seed/seed";

config({ path: ".env.local" });

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || !process.env.SUPABASE_DB_URL) {
    console.error("Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SUPABASE_DB_URL in .env.local first.");
    process.exit(1);
  }
  const sb = createClient(url, key, { auth: { persistSession: false } });
  for (const u of Object.values(DEMO_USERS)) {
    const { error } = await sb.auth.admin.createUser({ id: u.id, email: u.email, password: DEMO_PASSWORD, email_confirm: true });
    if (error && !/already/i.test(error.message)) throw error;
    console.log("auth user", u.email, error ? "(exists)" : "(created)");
  }
  const be = await createDbBackend();
  const [{ n }] = await be.transaction((tx) => tx.query<{ n: number }>("select count(*)::int n from shops"), null);
  if (n > 0) { console.log("Shops already present — skipping data seed."); await be.close(); return; }
  await seedAll(be, { localAuth: false });
  await be.close();
  console.log("Seed complete.");
}
main().catch((e) => { console.error(e); process.exit(1); });
