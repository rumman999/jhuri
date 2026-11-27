import { getTranslations } from "next-intl/server";
import { confirmClaimAction, endLiveAction, simulateCommentsAction } from "@/app/app/more-actions";
import { ActionButton } from "@/components/jhuri/action-button";
import { PageHeader, Pill, StatusBadge } from "@/components/jhuri/brand";
import { StartLive } from "@/components/jhuri/forms";
import { baseUrl, requireSeller, withShop } from "@/lib/context";
import { formatDhaka, formatTaka } from "@/lib/domain/text";
import { runTimers } from "@/lib/services/timers";

export default async function LivePage() {
  const ctx = await requireSeller(["owner", "staff"]);
  const t = await getTranslations();
  const url = await baseUrl();
  const d = await withShop(ctx, async (tx) => {
    await runTimers(tx, ctx.shop.id, url); // expire holds past 15 minutes
    const sessions = await tx.query<{ id: string; title: string; status: string; started_at: Date | null; ended_at: Date | null }>("select id, title, status, started_at, ended_at from live_sessions where shop_id=$1 order by created_at desc limit 5", [ctx.shop.id]);
    const claims = await tx.query<{ id: string; session_id: string; status: string; qty: number; expires_at: Date; handle: string; body: string; label: string; price: number }>(
      `select c.id, c.session_id, c.status, c.qty, c.expires_at, m.handle, m.body, p.code || coalesce(' ' || v.color,'') label, v.price
       from live_claims c join live_comments m on m.id=c.comment_id join variants v on v.id=c.variant_id join products p on p.id=v.product_id
       where c.shop_id=$1 order by c.created_at`, [ctx.shop.id]);
    const comments = await tx.query<{ session_id: string; handle: string; body: string; created_at: Date }>("select session_id, handle, body, created_at from live_comments where shop_id=$1 order by created_at", [ctx.shop.id]);
    return { sessions, claims, comments };
  });
  const live = d.sessions.find((s) => s.status === "live");
  return (
    <div className="space-y-4">
      <PageHeader title={t("nav.live")} sub="Comments with a product code hold stock for 15 minutes. Confirmed claims become orders." />
      {!live && <StartLive />}
      {d.sessions.map((s) => {
        const cl = d.claims.filter((c) => c.session_id === s.id);
        const cm = d.comments.filter((c) => c.session_id === s.id);
        const confirmed = cl.filter((c) => c.status === "confirmed");
        return (
          <section key={s.id} className="receipt space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{s.title} <Pill tone={s.status === "live" ? "red" : "stone"}>{s.status}</Pill></h2>
              {s.status === "live" && (
                <div className="flex gap-2">
                  <ActionButton action={simulateCommentsAction.bind(null, s.id)} label="Simulate comments" variant="outline" done="Comments received" />
                  <ActionButton action={endLiveAction.bind(null, s.id)} label="End live" variant="destructive" confirm="End the live session and release unconfirmed holds?" />
                </div>
              )}
            </div>
            {s.status === "ended" && (
              <p className="text-sm">Summary: {cm.length} comments · {cl.length} claims · {confirmed.length} confirmed · {cl.filter((c) => c.status === "expired").length} expired · <span className="num">{formatTaka(confirmed.reduce((x, c) => x + c.price * c.qty, 0))}</span> sold</p>
            )}
            <ul className="divide-y divide-dashed divide-input text-sm">
              {cl.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span><strong>{c.handle}</strong>: “{c.body}” → <span className="order-no">{c.label}</span> ×{c.qty}</span>
                  <span className="flex items-center gap-2">
                    {c.status === "held" && <span className="text-xs text-muted-foreground">until {formatDhaka(c.expires_at, { day: undefined, month: undefined })}</span>}
                    <StatusBadge status={c.status} label={t(`status.${c.status}`)} />
                    {c.status === "held" && <ActionButton action={confirmClaimAction.bind(null, c.id)} label="Confirm" size="sm" done="Order created" />}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
