// Channel adapters over a simulator. They model real platform rules; live APIs are swap-in.
import type { Tx } from "@/lib/db";
import { outboundDecision, windowState, type Channel } from "@/lib/domain/decisions";

export interface SendInput {
  shopId: string;
  conversationId: string;
  kind: "reply" | "order_link" | "payment_update" | "tracking" | "reminder" | "thank_you" | "marketing";
  body: string;
  /** approved WhatsApp template name; used only when the 24h window is closed */
  template?: string;
  now: Date;
  aiDraft?: boolean;
}

export interface SendResult {
  status: "sent" | "blocked_window" | "needs_approval";
  channel: Channel;
  usedTemplate: boolean;
}

/** Approved WhatsApp templates (simulated). Outside the window, only these can be sent. */
export const WA_TEMPLATES: Record<string, (vars: Record<string, string>) => string> = {
  payment_reminder: (v) => `Assalamu alaikum. Your order ${v.order_no} is waiting for payment. Pay here: ${v.link}`,
  shipping_update: (v) => `Your order ${v.order_no} has been shipped with ${v.courier}. Tracking: ${v.tracking}`,
  delivery_thanks: (v) => `Thank you for shopping with ${v.shop}. Your order ${v.order_no} was delivered.`,
};

export async function sendToCustomer(tx: Tx, input: SendInput): Promise<SendResult> {
  const [c] = await tx.query<{ channel: Channel; last_customer_msg_at: Date | null }>(
    "select channel, last_customer_msg_at from conversations where id = $1 and shop_id = $2",
    [input.conversationId, input.shopId],
  );
  if (!c) throw new Error("conversation not found");
  // Marketing never goes out automatically (approval matrix).
  if (input.kind === "marketing") {
    await tx.query(
      "insert into outbound_messages (shop_id, conversation_id, kind, body, status, send_at) values ($1,$2,$3,$4,'needs_approval',$5)",
      [input.shopId, input.conversationId, input.kind, input.body, input.now],
    );
    return { status: "needs_approval", channel: c.channel, usedTemplate: false };
  }
  const { open } = windowState(c.channel, c.last_customer_msg_at ? new Date(c.last_customer_msg_at) : null, input.now);
  const status = outboundDecision(c.channel, open, !!input.template);
  const usedTemplate = !open && status === "sent";
  await tx.query(
    "insert into outbound_messages (shop_id, conversation_id, kind, body, template, status, send_at) values ($1,$2,$3,$4,$5,$6,$7)",
    [input.shopId, input.conversationId, input.kind, input.body, usedTemplate ? input.template : null, status, input.now],
  );
  if (status === "sent") {
    await tx.query(
      "insert into messages (shop_id, conversation_id, direction, body, ai_draft, created_at) values ($1,$2,'out',$3,$4,$5)",
      [input.shopId, input.conversationId, input.body, !!input.aiDraft, input.now],
    );
  }
  return { status, channel: c.channel, usedTemplate };
}

/** Simulated inbound webhook: a customer message arrives on a channel. */
export async function receiveFromCustomer(tx: Tx, shopId: string, conversationId: string, body: string, at: Date, attachmentUrl?: string) {
  const [m] = await tx.query<{ id: string }>(
    "insert into messages (shop_id, conversation_id, direction, body, attachment_url, created_at) values ($1,$2,'in',$3,$4,$5) returning id",
    [shopId, conversationId, body, attachmentUrl ?? null, at],
  );
  await tx.query("update conversations set last_customer_msg_at = $1 where id = $2", [at, conversationId]);
  return m.id;
}

// ---------------- payments & couriers (simulators) ----------------
export async function simulateWalletReceipt(tx: Tx, shopId: string, w: { method: "bkash" | "nagad"; trxId: string; amount: number; sender: string | null; at: Date }) {
  await tx.query(
    `insert into wallet_transactions (shop_id, method, trx_id, amount, sender_phone, received_at)
     values ($1,$2,$3,$4,$5,$6) on conflict (method, trx_id) do nothing`,
    [shopId, w.method, w.trxId, w.amount, w.sender, w.at],
  );
}

const PREFIX = { steadfast: "SF", pathao: "PT", redx: "RX" } as const;

export function simulateCourierBooking(courier: keyof typeof PREFIX): { trackingNo: string } {
  return { trackingNo: `${PREFIX[courier]}${Math.floor(1000000 + Math.random() * 8999999)}` };
}
