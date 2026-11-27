import type { Tx } from "@/lib/db";
import type { Zone } from "@/lib/domain/districts";

export interface Runtime {
  fees: Record<Zone, number>;
  aiDailyCap: number;
  autoBookLimit: number;
  clockOffsetSeconds: number;
  now: Date; // shop clock (real time + demo fast-forward offset)
  bkashNumber: string | null;
  nagadNumber: string | null;
}

export async function runtime(tx: Tx, shopId: string): Promise<Runtime> {
  const [r] = await tx.query<{
    fee_inside_dhaka: number; fee_sub_dhaka: number; fee_outside_dhaka: number; ai_daily_cap: number;
    auto_book_limit: number; clock_offset_seconds: number; now_at: Date; bkash_number: string | null; nagad_number: string | null;
  }>("select * from shop_runtime($1)", [shopId]);
  if (!r) throw new Error("Shop not found or not a member");
  return {
    fees: { inside_dhaka: r.fee_inside_dhaka, sub_dhaka: r.fee_sub_dhaka, outside_dhaka: r.fee_outside_dhaka },
    aiDailyCap: r.ai_daily_cap,
    autoBookLimit: r.auto_book_limit,
    clockOffsetSeconds: r.clock_offset_seconds,
    now: new Date(r.now_at),
    bkashNumber: r.bkash_number,
    nagadNumber: r.nagad_number,
  };
}

export interface Actor {
  type: "user" | "agent" | "system";
  id: string;
}

export async function audit(tx: Tx, shopId: string, actor: Actor, action: string, entity: string, entityId: string | null, diff: Record<string, unknown> = {}) {
  await tx.query(
    "insert into audit_logs (shop_id, actor_type, actor_id, action, entity, entity_id, diff) values ($1,$2,$3,$4,$5,$6,$7)",
    [shopId, actor.type, actor.id, action, entity, entityId, JSON.stringify(diff)],
  );
}

export async function orderEvent(tx: Tx, shopId: string, orderId: string, kind: string, label: string, actorType: "user" | "agent" | "system" | "customer", at: Date, meta: Record<string, unknown> = {}) {
  await tx.query(
    "insert into order_events (shop_id, order_id, kind, label, actor_type, meta, created_at) values ($1,$2,$3,$4,$5,$6,$7)",
    [shopId, orderId, kind, label, actorType, JSON.stringify(meta), at],
  );
}

export class UserError extends Error {
  constructor(message: string, public code = "bad_request") {
    super(message);
  }
}
