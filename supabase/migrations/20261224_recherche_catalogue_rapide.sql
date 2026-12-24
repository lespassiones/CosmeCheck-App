-- Recherche catalogue : 10,8 s sur « creme », 4,4 s sur « ce », alors que la base coupe a 3 s sans compte (8 s avec).
-- Un mot frequent ou de deux lettres ramenait des dizaines de milliers de lignes, toutes notees puis triees.
-- L'index couvrant range deja les produits actifs par note : on le descend et on s'arrete des qu'on a assez de lignes.
-- CREATE INDEX CONCURRENTLY se lance seul, hors transaction.
CREATE INDEX CONCURRENTLY IF NOT EXISTS catalog_recherche_idx
  ON cosme_check.catalog USING btree (score DESC NULLS LAST, ean) INCLUDE (search_key) WHERE is_active;

-- Meme resultat et meme ordre qu'avant. product_score_cap ne baisse la note que d'environ 150 produits sur 478 000 :
-- prendre 200 candidats de plus que la page demandee suffit pour que le classement final soit exact.
CREATE OR REPLACE FUNCTION cosme_check.cosme_check_search_catalog(p_query text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS TABLE(ean text, brand text, name text, category text, image_url text, source_url text, score numeric, score_label text, score_tone text, count_total bigint, count_orange bigint, count_rouge bigint, ingredients_text text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'cosme_check', 'public', 'pg_temp'
 -- Deux mots frequents (« gel douche ») trompent l'estimation de Postgres : il repart sur l'index trigram et relit des
 -- milliers de pages (1,7 s). Sans lui, le pire cas est un parcours entier de l'index couvrant (environ 0,2 s).
 SET enable_bitmapscan TO off
AS $function$
declare
  norm text := cosme_check.f_searchkey(p_query);
  toks text[];
  t text;
  where_sql text := '';
  nb integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  saut integer := greatest(coalesce(p_offset, 0), 0);
begin
  toks := regexp_split_to_array(btrim(norm), '\s+');
  foreach t in array toks loop
    if length(t) >= 1 then
      where_sql := where_sql
        || case when where_sql = '' then '' else ' and ' end
        || 'c.search_key like ' || quote_literal('%' || t || '%');
    end if;
  end loop;
  if where_sql = '' then
    return;
  end if;

  return query execute format($q$
    with candidats as (
      select c.ean, c.score
      from cosme_check.catalog c
      where c.is_active and (%s)
      order by c.score desc nulls last, c.ean
      limit %s
    ), page as (
      select k.ean, coalesce(psc.count_orange, 0) as orange, coalesce(psc.count_rouge, 0) as rouge,
             least(k.score, case
               when coalesce(psc.count_rouge, 0) >= 2 or coalesce(psc.count_orange, 0) >= 4 then 8.9
               when coalesce(psc.count_rouge, 0) >= 1 then 12.9
               else k.score end) as rang
      from candidats k
      left join cosme_check.product_score_cap psc on psc.ean = k.ean
      order by rang desc nulls last, k.ean
      limit %s offset %s
    )
    select c.ean::text, c.brand::text, c.name::text, c.category::text,
           c.image_url::text, c.source_url::text, c.score::numeric,
           c.score_label::text, c.score_tone::text, c.count_total::bigint,
           page.orange::bigint, page.rouge::bigint, c.ingredients_text::text
    from page
    join cosme_check.catalog c on c.ean = page.ean
    order by page.rang desc nulls last, page.ean
  $q$, where_sql, saut::bigint + nb + 200, nb, saut);
end;
$function$;
