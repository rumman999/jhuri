import { getTranslations } from "next-intl/server";
import { PageHeader, Pill } from "@/components/jhuri/brand";
import { PostStudio } from "@/components/jhuri/forms";
import { requireSeller, withShop } from "@/lib/context";
import { formatDhaka } from "@/lib/domain/text";

export default async function PostsPage() {
  const ctx = await requireSeller(["owner", "staff"]);
  const t = await getTranslations("posts");
  const d = await withShop(ctx, async (tx) => ({
    products: await tx.query<{ id: string; code: string; title_en: string }>("select id, code, title_en from products where shop_id=$1 and status='active' order by code", [ctx.shop.id]),
    posts: await tx.query<{ id: string; caption: string; hashtags: string[]; lang: string; status: string; ai_draft: boolean; created_at: Date }>("select id, caption, hashtags, lang, status, ai_draft, created_at from posts where shop_id=$1 order by created_at desc limit 12", [ctx.shop.id]),
  }));
  return (
    <div className="space-y-4">
      <PageHeader title={t("title")} sub={t("empty")} />
      <PostStudio products={d.products} />
      <ul className="grid gap-3 md:grid-cols-2">
        {d.posts.map((p) => (
          <li key={p.id} className="receipt p-4">
            <div className="mb-1 flex gap-2">{p.ai_draft ? <Pill tone="amber">AI draft</Pill> : <Pill tone="stone">{p.status}</Pill>}<span className="text-xs text-muted-foreground">{formatDhaka(p.created_at)} · {p.lang}</span></div>
            <p className="font-bangla whitespace-pre-wrap text-sm">{p.caption}</p>
            <p className="mt-1 text-sm text-brand">{p.hashtags.join(" ")}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
