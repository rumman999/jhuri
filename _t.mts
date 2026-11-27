import { createPglite } from "@/lib/db/backend";
const be = await createPglite("/tmp/claude-1000/-home-spybuntu-Code-cloudBangla-zeroshot/5bf096cf-00e8-49f5-80d2-be7c681fe095/scratchpad/pgl-copy");
const q = () => be.transaction(async (tx) => { await tx.query("select pg_sleep(0.05)"); return (await tx.query("select count(*) from orders"))[0]; }, { role: "authenticated", sub: "a0000000-0000-4000-8000-000000000001" });
try { console.log(await Promise.all([q(), q(), q()])); } catch (e) { console.log("ERR", e); }
