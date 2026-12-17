-- Recherche catalogue : repasser par l'index trigram pour anon et authenticated.
-- La policy RLS de catalog (is_active = true) est une barriere de securite : LIKE n'est pas
-- leakproof, donc Postgres ne peut pas l'utiliser comme condition d'index sous RLS. Resultat :
-- parcours complet de la table (480 Mo) a chaque recherche de l'app, et coupure a 3 s (anon).
-- SECURITY DEFINER : la fonction filtre deja is_active et ne rend que des colonnes publiques
-- (memes droits de lecture que la policy). Le statement_timeout de l'appelant reste applique.
CREATE OR REPLACE FUNCTION cosme_check.cosme_check_search_catalog(p_query text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS TABLE(ean text, brand text, name text, category text, image_url text, source_url text, score numeric, score_label text, score_tone text, count_total bigint, count_orange bigint, count_rouge bigint, ingredients_text text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'cosme_check', 'public', 'pg_temp'
AS $function$
declare
  norm text := cosme_check.f_searchkey(p_query);
  toks text[];
  t text;
  where_sql text := '';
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
    where_sql := 'false';
  end if;

  return query execute format($q$
    select c.ean::text, c.brand::text, c.name::text, c.category::text,
           c.image_url::text, c.source_url::text, c.score::numeric,
           c.score_label::text, c.score_tone::text, c.count_total::bigint,
           coalesce(psc.count_orange,0)::bigint, coalesce(psc.count_rouge,0)::bigint,
           c.ingredients_text::text
    from cosme_check.catalog c
    left join cosme_check.product_score_cap psc on psc.ean = c.ean
    where c.is_active and (%s)
    order by least(c.score, case
              when coalesce(psc.count_rouge,0) >= 2 or coalesce(psc.count_orange,0) >= 4 then 8.9
              when coalesce(psc.count_rouge,0) >= 1 then 12.9
              else c.score end) desc nulls last, c.ean
    limit %s offset %s
  $q$,
    where_sql,
    least(greatest(coalesce(p_limit, 50), 1), 200),
    greatest(coalesce(p_offset, 0), 0)
  );
end;
$function$;
