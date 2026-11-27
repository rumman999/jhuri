import "server-only";
import { router } from "@/lib/ai";
import { asService } from "@/lib/db";

export interface KbHit {
  id: string;
  slug: string;
  title: string;
  content: string;
  score: number;
  via: string[];
}

/**
 * Hybrid retrieval: pgvector cosine + 'simple' full-text + trigram, fused with reciprocal rank.
 * Always filtered to the shop's own docs plus global docs.
 */
export async function searchKb(shopId: string, query: string, k = 4, opts: { aiOff?: boolean } = {}): Promise<KbHit[]> {
  const emb = opts.aiOff ? null : await router.embed(query).catch(() => null);
  const vec = emb && emb.ok ? `[${emb.vector.join(",")}]` : null;
  const rows = await asService((tx) =>
    tx.query<{ id: string; slug: string; title: string; content: string; r_vec: number | null; r_fts: number | null; r_trgm: number | null }>(
      `with scoped as (
         select c.id, c.content, c.embedding, c.tsv, d.slug, d.title from kb_chunks c join kb_documents d on d.id = c.document_id
         where c.shop_id = $1 or c.shop_id is null),
       v as (select id, row_number() over (order by embedding <=> $2::vector) r from scoped
             where $2::text is not null and embedding is not null order by embedding <=> $2::vector limit 8),
       f as (select id, row_number() over (order by ts_rank(tsv, q) desc) r from scoped, plainto_tsquery('simple', $3) q
             where tsv @@ q limit 8),
       t as (select id, row_number() over (order by similarity(content, $3) desc) r from scoped
             where similarity(content, $3) > 0.05 order by similarity(content, $3) desc limit 8)
       select s.id, s.slug, s.title, s.content, v.r r_vec, f.r r_fts, t.r r_trgm
       from scoped s left join v on v.id=s.id left join f on f.id=s.id left join t on t.id=s.id
       where v.id is not null or f.id is not null or t.id is not null`,
      [shopId, vec, query],
    ),
  );
  return rows
    .map((r) => {
      const via: string[] = [];
      let score = 0;
      for (const [name, rank] of [["vector", r.r_vec], ["fulltext", r.r_fts], ["trigram", r.r_trgm]] as const) {
        if (rank != null) {
          score += 1 / (60 + Number(rank));
          via.push(name);
        }
      }
      return { id: r.id, slug: r.slug, title: r.title, content: r.content, score, via };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}
