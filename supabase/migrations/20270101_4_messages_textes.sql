-- Notifications : textes plus commerciaux (décision de Brian). APPLIQUÉ le 01/01/2027 à 23 h 53.
-- Fichier écrit par scripts/messages/construire.py, à partir de scripts/messages/textes.py.
--
-- Ne change PAS : le nombre, les jours, les heures, les personnes, le refus des notifications.
-- Change : les mots, l'écran ouvert par quelques textes, et l'ordre (chacun son tour au lieu d'un tirage au sort).
-- Se rejoue sans risque. À REJOUER si 20270101_3_offre_bascule.sql repasse : il réécrit sept de ces messages.
-- Annuler : ../en-attente/messages_1_retour_arriere.sql.

begin;
set local statement_timeout = '60s';

-- 1. Les textes en place, gardés pour le retour en arrière. « m » marque les nôtres : un texte déjà à nous
--    n'est jamais pris pour un ancien, et un texte réécrit entre-temps par la bascule est gardé à son tour.
create table if not exists cosme_check.notif_textes_avant (
  key text primary key, label text not null, description text, deeplink text, variants jsonb not null, garde_le timestamptz not null default now());
alter table cosme_check.notif_textes_avant enable row level security;
revoke all on cosme_check.notif_textes_avant from public, anon, authenticated;
insert into cosme_check.notif_textes_avant (key, label, description, deeplink, variants)
select key, label, description, deeplink, variants from cosme_check.notification_scenarios
 where enabled and not coalesce(variants -> 0 ? 'm', false)
on conflict (key) do update set variants = excluded.variants, garde_le = now();

-- 2. Nouvelles fonctions ------------------------------------------------------
-- Première lettre en majuscule.
create or replace function cosme_check.notif_majuscule(p text)
returns text language sql immutable as $fn$ select upper(left(p, 1)) || substr(p, 2) $fn$;

-- Son produit en deux ou trois mots : « ta crème », « ton shampooing ». Le message se lit sur l'écran
-- verrouillé : tout ce qui dirait un souci de santé, l'intimité, un enfant ou une grossesse rend null
-- (« ton dernier produit »), et un soin anti-imperfections ou antichute reste « ton soin du visage », « ton shampooing ».
create or replace function cosme_check.notif_type(p_rayon text, p_nom text)
returns text language sql immutable as $fn$
  select case
    when r ~ 'intime|grossesse|vergeture|cellulite|minceur|buste|^sante|papier-toilette|appareil-dentaire|haleine|bebe|enfant|baby|pieds|coffret|calendrier|accessoires|diy|massage|huile-essentielle|sommeil|rasoir|epilation|tatouage|ongles-et-acc|imperfections-corps'
      or n ~ 'intime|grossesse|maternite|vergeture|cellulite|hemorr|mycose|bebe|enfant|\mbaby\M|\mkids?\M|coffret|calendrier' then null
    when r ~ 'coloration' then 'ta coloration'
    when r ~ 'apres-shampo' then 'ton après-shampooing'
    when r ~ 'shampo' then 'ton shampooing'
    when r ~ 'masque-capillaire' then 'ton masque pour cheveux'
    when r ~ 'huile-capillaire' then 'ton huile pour cheveux'
    when r ~ 'creme-coiffante' then 'ta crème coiffante'
    when r ~ 'produits-coiffants' then 'ton produit coiffant'
    when r ~ '^coiffure' then 'ton soin pour cheveux'
    when r ~ 'spray-solaire' then 'ton spray solaire'
    when r ~ 'produit-solaire/(creme|protection)-solaire' then 'ta crème solaire'
    when r ~ 'apres-soleil' then 'ton après-soleil'
    when r ~ 'autobronzant' then 'ton autobronzant'
    when r ~ 'dentifrice' then 'ton dentifrice'
    when r ~ 'bain-de-bouche' then 'ton bain de bouche'
    when r ~ 'deodorant' then 'ton déodorant'
    when r ~ '^hygiene-du-corps/savon|produit-de-bain/savon' then 'ton savon'
    when r ~ 'gel-douche' then 'ton gel douche'
    when r ~ '^parfum/' then 'ton parfum'
    when r ~ 'mascara' and r !~ 'sourcils' then 'ton mascara'
    when r ~ 'rouge-a-levres' then 'ton rouge à lèvres'
    when r ~ '/fond-de-teint$' then 'ton fond de teint'
    when r ~ 'demaquillant' then 'ton démaquillant'
    when r ~ '^maquillage' then 'ton maquillage'
    when r ~ 'vernis-et-base|vernis-a-ongles' then 'ton vernis'
    when r ~ 'mousse-et-gel-de-rasage' then 'ton produit de rasage'
    when r ~ 'soin-de-la-barbe' then 'ton soin pour la barbe'
    when r !~ '^soin-du-corps-et-visage' then null
    when r ~ 'nettoyant' then 'ton nettoyant visage'
    when r ~ 'gommage-' then 'ton gommage'
    when r ~ 'masque-(?!et-)' then 'ton masque'
    when r ~ 'levres' then 'ton soin des lèvres'
    when r ~ 'soin-des-mains' then 'ton soin des mains'
    when r ~ 'soin-des-yeux|contour-yeux|cernes' then 'ton soin des yeux'
    when r ~ 'acne|imperfection' then 'ton soin du visage'
    when r ~ 'serum' or n ~ '\mserum' then 'ton sérum'
    when n ~ '\mhuile' then 'ton huile'
    when n ~ '\mbaume' then 'ton baume'
    when n ~ '\mlait\M' and r ~ 'corps$' then 'ton lait pour le corps'
    when n ~ '\mcreme' or r ~ '/creme-(visage|anti-age)' then 'ta crème'
    when r ~ 'creme-hydratante|anti-age' then 'ton soin hydratant'
    else 'ton soin' end
  from (select lower(coalesce(p_rayon, '')) as r,
               translate(lower(coalesce(p_nom, '')), 'àâäéèêëîïôöùûüç', 'aaaeeeeiioouuuc') as n) q
$fn$;

-- Questions qui se lisent bien sur un écran verrouillé : un « vrai ou faux » du quotidien. Pas de mot
-- technique, pas de souci de santé, pas d'affirmation risquée qu'on pourrait lire sans ouvrir la réponse.
create or replace function cosme_check.notif_quiz_simple(p_kind text, p_rayon text, p_question text)
returns boolean language sql immutable as $fn$
  select p_kind = 'myth'
     and p_rayon in ('idées reçues', 'routine', 'marketing', 'nettoyage', 'hygiène', 'beaute', 'peau', 'conservation')
     and length(p_question) <= 110
     and p_question !~* 'ingr[ée]dient|cancer|allerg|acn[ée]|bouton|soleil|solaire|stress|rides|anti-[âa]ge|antibact|bicarbonate|citron|huiles essentielles|collag|micellaire|surgras|dermato|sans parfum|parfum (pur|directement)|taches|pique|tiraille|irrit|b[ée]b[ée]|sale\M|lavage|anti-pollution|bio\M|pore'
$fn$;

revoke all on function cosme_check.notif_majuscule(text) from public, anon, authenticated;
revoke all on function cosme_check.notif_type(text, text) from public, anon, authenticated;
revoke all on function cosme_check.notif_quiz_simple(text, text, text) from public, anon, authenticated;

-- 3. Faits : le type de produit en plus (le reste est identique au 26/10/2026) --
create or replace function cosme_check.notif_user_facts()
returns table (uid uuid, facts jsonb)
language sql stable security definer set search_path to 'cosme_check', 'public' as $fn$
  with u as (select distinct pt.user_id as uid from cosme_check.push_tokens pt),
  base as (
    select u.uid, up.first_name, coalesce(up.tier, 'free') as tier
    from u join cosme_check.user_profiles up on up.id = u.uid
    where coalesce(up.preferences -> 'notifications' ->> 'enabled', 'true') <> 'false'
      and up.suspended_at is null
  )
  select b.uid, jsonb_build_object(
    'prenom', nullif(initcap(split_part(btrim(coalesce(b.first_name, '')), ' ', 1)), ''),
    'tier', b.tier,
    'credits', coalesce(ct.credit_amount, case when b.tier = 'premium' then 50 else 5 end),
    'n_analyses', a.n,
    'last_analysis_id', la.id, 'last_label', la.label, 'last_type', cosme_check.notif_type(la.rayon, la.label), 'last_score', la.score, 'last_ean', la.ean, 'last_at', la.created_at,
    'jours_inactif', case when la.created_at is null then null else floor(extract(epoch from now() - la.created_at) / 86400)::int end,
    'n_routine', r.n, 'n_soir', r.n_soir, 'produit_soir', r.produit_soir,
    'faible_label', rf.label, 'faible_type', cosme_check.notif_type(rf.rayon, rf.label), 'faible_score', rf.score, 'faible_analysis_id', rf.id,
    'n_promesses', c.n, 'n_advisor', adv.n, 'goal_eval', ge.ok,
    'credits_used_today', coalesce(cr.used, 0),
    'sent_today', st.n, 'slots_today', st.slots
  )
  from base b
  left join cosme_check.credit_tiers ct on ct.tier = b.tier
  cross join lateral (select count(*)::int as n from cosme_check.analyses x where x.user_id = b.uid) a
  left join lateral (
    select x.id, x.ean, x.score, x.created_at, coalesce(x.category_precise, x.category) as rayon, coalesce(nullif(btrim(x.product_label), ''), x.name) as label
    from cosme_check.analyses x where x.user_id = b.uid order by x.created_at desc limit 1) la on true
  cross join lateral (
    select count(*)::int as n,
           count(*) filter (where ri.kind = 'routine' and ri.time_of_day in ('evening', 'both'))::int as n_soir,
           (array_agg(coalesce(nullif(btrim(an.product_label), ''), an.name) order by ri.position)
              filter (where ri.kind = 'routine' and ri.time_of_day in ('evening', 'both')))[1] as produit_soir
    from cosme_check.routine_items ri left join cosme_check.analyses an on an.id = ri.analysis_id
    where ri.user_id = b.uid) r
  left join lateral (
    select an.id, coalesce(nullif(btrim(an.product_label), ''), an.name) as label, an.score, coalesce(an.category_precise, an.category) as rayon
    from cosme_check.routine_items ri join cosme_check.analyses an on an.id = ri.analysis_id
    where ri.user_id = b.uid and an.score is not null and an.score < 9
    order by an.score asc limit 1) rf on true
  cross join lateral (select count(*)::int as n from cosme_check.coherence_analyses x where x.user_id = b.uid) c
  cross join lateral (select count(*)::int as n from cosme_check.advisor_conversations x where x.user_id = b.uid) adv
  cross join lateral (select exists (select 1 from cosme_check.routine_goal_coverage g where g.user_id = b.uid) as ok) ge
  left join lateral (
    select x.used from cosme_check.user_credits x
    where x.user_id = b.uid and x.day >= (now() at time zone 'Europe/Paris')::date - 1
    order by x.day desc limit 1) cr on true
  cross join lateral (
    select count(*)::int as n,
           coalesce(jsonb_agg(distinct o.data ->> 'slot') filter (where o.data ? 'slot'), '[]'::jsonb) as slots
    from cosme_check.notification_outbox o
    where o.user_id = b.uid and o.status <> 'canceled'
      and o.created_at >= ((now() at time zone 'Europe/Paris')::date)::timestamp at time zone 'Europe/Paris') st
$fn$;

-- 4. Gabarits : {ton_produit}, {ton_faible} et leur version en majuscule -------
create or replace function cosme_check.notif_render(p_tpl text, f jsonb)
returns text language sql stable as $fn$
  select case when s is null or btrim(s) = '' then null
              else upper(left(btrim(s), 1)) || substr(btrim(s), 2) end
  from (
    select regexp_replace(
      replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(
        p_tpl,
        '{p}', coalesce((f ->> 'prenom') || ', ', '')),
        '{prenom}', coalesce(f ->> 'prenom', '')),
        '{produit}', coalesce(cosme_check.notif_short(f ->> 'last_label'), 'ton dernier produit')),
        '{note}', coalesce(cosme_check.notif_score(f ->> 'last_score'), '?')),
        '{nb_analyses}', coalesce(f ->> 'n_analyses', '0')),
        '{analyses_txt}', case when (f ->> 'n_analyses')::int = 1 then '1 produit' else coalesce(f ->> 'n_analyses', '0') || ' produits' end),
        '{produits_routine}', case when (f ->> 'n_routine')::int = 1 then '1 produit' else coalesce(f ->> 'n_routine', '0') || ' produits' end),
        '{produit_faible}', coalesce(cosme_check.notif_short(f ->> 'faible_label'), 'un produit')),
        '{note_faible}', coalesce(cosme_check.notif_score(f ->> 'faible_score'), '?')),
        '{produit_soir}', coalesce(cosme_check.notif_short(f ->> 'produit_soir'), 'tes soins')),
        '{autres_soir}', case when (f ->> 'n_soir')::int = 2 then ' et 1 autre soin'
                              when (f ->> 'n_soir')::int > 2 then ' et ' || ((f ->> 'n_soir')::int - 1) || ' autres soins' else '' end),
        '{credits}', coalesce(f ->> 'credits', '5')),
        '{question}', coalesce(left(f ->> 'question', 170), '')),
        '{question_id}', coalesce(f ->> 'question_id', '')),
        '{ingredient}', coalesce(f ->> 'ingredient', '')),
        '{ingredient_slug}', coalesce(f ->> 'ingredient_slug', '')),
        '{last_analysis_id}', coalesce(f ->> 'last_analysis_id', '')),
        '{faible_analysis_id}', coalesce(f ->> 'faible_analysis_id', '')),
        '{ton_produit}', coalesce(f ->> 'last_type', 'ton dernier produit')),
        '{Ton_produit}', cosme_check.notif_majuscule(coalesce(f ->> 'last_type', 'ton dernier produit'))),
        '{ton_faible}', coalesce(f ->> 'faible_type', 'un de tes produits')),
        '{Ton_faible}', cosme_check.notif_majuscule(coalesce(f ->> 'faible_type', 'un de tes produits'))),
      '\s{2,}', ' ', 'g') as s
  ) q
$fn$;

-- 5. Planificateur : textes chacun son tour, écran propre à un texte, quiz simple --
create or replace function public.cosme_check_run_notif_planner_v2(p_slot text, p_dry_run boolean default true)
returns jsonb
language plpgsql security definer set search_path to 'cosme_check', 'public' as $fn$
declare
  v_enabled boolean;
  v_today date := (now() at time zone 'Europe/Paris')::date;
  v_day bigint := floor(extract(epoch from now()) / 86400)::bigint;
  v_quiz text;
  v_quiz_id uuid;
  v_ing_name text;
  v_ing_slug text;
  v_extra jsonb;
  v_queued integer := 0;
  v_summary jsonb;
  v_sample jsonb;
begin
  if p_slot is null or p_slot not in ('matin', 'midi', 'soir') then
    return jsonb_build_object('ok', false, 'error', 'bad_slot');
  end if;
  select notif_planner_enabled into v_enabled from cosme_check.app_config where id = 1;
  if not p_dry_run and coalesce(v_enabled, false) = false then
    return jsonb_build_object('ok', false, 'error', 'planner_disabled');
  end if;

  -- Quiz du jour : seulement des « vrai ou faux » du quotidien (notif_quiz_simple), l'un après
  -- l'autre, un jour sur deux. Le tap ouvre /quiz/<id>, qui affiche CETTE question.
  select d.question, d.id into v_quiz, v_quiz_id from (
    select question, id, (row_number() over (order by order_index, id) - 1) as pos, count(*) over () as n
    from cosme_check.daily_picks where cosme_check.notif_quiz_simple(kind, category, question)) d
  where d.pos = (v_day / 2) % d.n;

  -- Ingrédient du jour : rotation sur les 300 plus fréquents ayant une fiche.
  select i.name, i.slug into v_ing_name, v_ing_slug from (
    select t.name, t.slug, (row_number() over (order by t.prevalence_pct desc nulls last, t.slug) - 1) as pos, count(*) over () as n
    from (select name, slug, prevalence_pct from cosme_check.ingredients
          where slug is not null and description is not null and length(description) > 120
          order by prevalence_pct desc nulls last, slug limit 300) t) i
  where i.pos = v_day % i.n;

  v_extra := jsonb_build_object('question', v_quiz, 'question_id', v_quiz_id,
                                'ingredient', initcap(lower(v_ing_name)), 'ingredient_slug', v_ing_slug);

  create temp table if not exists _notif_plan (uid uuid, scenario text, title text, body text, deeplink text) on commit drop;
  alter table _notif_plan add column if not exists texte integer;
  delete from _notif_plan where true;

  insert into _notif_plan (uid, scenario, title, body, deeplink, texte)
  with facts as (
    select f.uid, f.facts || v_extra as f from cosme_check.notif_user_facts() f
  ), elig as (
    select fa.uid, fa.f, s.key, s.priority, s.fallback, s.deeplink, s.variants
    from facts fa
    join cosme_check.notification_scenarios s on s.enabled and s.slot = p_slot and jsonb_array_length(s.variants) > 0
    where (fa.f ->> 'sent_today')::int < 3
      and not ((fa.f -> 'slots_today') ? p_slot)
      and cosme_check.notif_segment_match(s.segment, fa.f)
      and not exists (
        select 1 from cosme_check.notification_outbox o
        where o.user_id = fa.uid and o.scenario = s.key and o.status <> 'canceled'
          and o.created_at > now() - make_interval(days => greatest(s.cooldown_days, 1)) + interval '3 hours')
  ), pick as (
    select distinct on (uid) * from elig
    order by uid, fallback asc, priority asc, (hashtext(uid::text || key || v_today::text)::bigint & 2147483647)
  )
  select p.uid, p.key,
         cosme_check.notif_render(v ->> 'title', p.f),
         cosme_check.notif_render(v ->> 'body', p.f),
         cosme_check.notif_render(coalesce(v ->> 'deeplink', p.deeplink), p.f),
         (v ->> 'm')::int
  from pick p
  cross join lateral (
    -- Le texte suivant de la liste, pas un tirage au sort : aucun ne revient avant que tous soient passés.
    -- Un texte qui cite la note est sauté quand la note manque.
    select t.v from (
      select e.v, row_number() over (order by e.i) - 1 as pos, count(*) over () as n
      from jsonb_array_elements(p.variants) with ordinality e(v, i)
      where p.f ->> 'last_score' is not null or e.v::text not like '%{note}%') t
    where t.pos = (select count(*) from cosme_check.notification_outbox o
                   where o.user_id = p.uid and o.scenario = p.key and o.status <> 'canceled') % t.n) vv;

  delete from _notif_plan where title is null or body is null;

  if not p_dry_run then
    with ins as (
      insert into cosme_check.notification_outbox (user_id, scenario, title, body, deeplink, data, scheduled_at, dedup_key, created_by)
      select uid, scenario, title, body, deeplink, jsonb_strip_nulls(jsonb_build_object('slot', p_slot, 'scenario', scenario, 'texte', texte)), now(),
             scenario || ':' || uid::text || ':' || v_today::text, 'planner_v2'
      from _notif_plan
      on conflict (dedup_key) where dedup_key is not null do nothing
      returning 1)
    select count(*) into v_queued from ins;
  end if;

  select coalesce(jsonb_object_agg(scenario, n), '{}'::jsonb) into v_summary
  from (select scenario, count(*) as n from _notif_plan group by scenario) x;
  select coalesce(jsonb_agg(jsonb_build_object('user', left(uid::text, 8), 'scenario', scenario, 'title', title, 'body', body, 'deeplink', deeplink)), '[]'::jsonb)
    into v_sample from (select * from _notif_plan order by scenario limit 60) y;

  return jsonb_build_object('ok', true, 'dry_run', p_dry_run, 'slot', p_slot, 'day', v_today,
                            'planned', (select count(*) from _notif_plan), 'queued', v_queued,
                            'by_scenario', v_summary, 'sample', case when p_dry_run then v_sample else '[]'::jsonb end);
end;
$fn$;

-- 6. Les textes ---------------------------------------------------------------
update cosme_check.notification_scenarios s
   set variants = n.variants, updated_at = now()
  from (values
    ('reactivation_90d', $j$[
      {"title": "{p}ça fait plus de 3 mois", "body": "Tes produits ont sûrement changé. Vérifie en 10 secondes s'ils te conviennent.", "m": 1},
      {"title": "Ta peau a changé depuis ?", "body": "{p}refais le point sur tes produits, on s'occupe du reste.", "m": 2},
      {"title": "Avant de racheter {ton_produit}", "body": "{p}regarde s'il y a mieux pour toi. Ça prend 10 secondes.", "m": 3, "deeplink": "/analyse/{last_analysis_id}"}
    ]$j$::jsonb),
    ('reactivation_60d', $j$[
      {"title": "{p}2 mois sans nouvelles", "body": "Tu as sûrement de nouveaux produits. Vois lesquels valent le coup.", "m": 1},
      {"title": "Tes besoins ont évolué ?", "body": "{p}vérifie si tes produits te correspondent encore.", "m": 2},
      {"title": "Et si tu trouvais ton préféré ?", "body": "{p}il est peut-être déjà dans l'appli. Viens voir.", "m": 3, "deeplink": "/(tabs)"}
    ]$j$::jsonb),
    ('reactivation_30d', $j$[
      {"title": "{p}un mois déjà", "body": "Un nouveau produit dans ta salle de bain ? Scanne-le avant de l'adopter.", "m": 1},
      {"title": "Ta routine te va toujours ?", "body": "{Ton_produit} avait {note}/20. Compare avec tes nouveautés.", "m": 2},
      {"title": "Bientôt à court ?", "body": "{p}avant de racheter {ton_produit}, regarde s'il y a mieux pour toi.", "m": 3, "deeplink": "/analyse/{last_analysis_id}"},
      {"title": "Un produit te tente ?", "body": "Scanne-le en magasin, avant de passer en caisse. Tu choisis le bon du premier coup.", "m": 4},
      {"title": "Tes produits t'attendent", "body": "{p}retrouve tout ce que tu as vérifié, avec les notes.", "m": 5, "deeplink": "/(tabs)/history"}
    ]$j$::jsonb),
    ('winback_14d', $j$[
      {"title": "{p}deux semaines sans scan", "body": "Tu as analysé {analyses_txt}. Le prochain sera peut-être ton meilleur.", "m": 1},
      {"title": "Tes objectifs beauté t'attendent", "body": "{p}reprends là où tu en étais : un scan suffit.", "m": 2},
      {"title": "Un produit te fait de l'œil ?", "body": "{p}vérifie d'abord s'il est fait pour toi. Tu achètes l'esprit tranquille.", "m": 3},
      {"title": "Et si tu trouvais encore mieux ?", "body": "Pars de {ton_produit} et regarde ce qui existe pour le même usage.", "m": 4, "deeplink": "/analyse/{last_analysis_id}"}
    ]$j$::jsonb),
    ('winback_7d', $j$[
      {"title": "Un nouveau produit chez toi ?", "body": "{p}découvre sa note et s'il convient à ta peau en 10 secondes.", "m": 1},
      {"title": "Ta salle de bain a changé ?", "body": "Scanne tes derniers achats et vois s'ils méritent leur place.", "m": 2}
    ]$j$::jsonb),
    ('routine_weak_product', $j$[
      {"title": "{p}ta routine mérite mieux", "body": "{Ton_faible} n'a que {note_faible}/20. Regarde s'il existe mieux pour le même usage.", "m": 1},
      {"title": "Un produit de ta routine est à revoir", "body": "{Ton_faible} : {note_faible}/20. Regarde s'il y a mieux noté.", "m": 2},
      {"title": "Bientôt fini ?", "body": "Ne rachète pas {ton_faible} les yeux fermés. Regarde d'abord s'il y a mieux pour toi.", "m": 3},
      {"title": "Par où commencer ?", "body": "{p}par {ton_faible}, {note_faible}/20 : c'est là que tu as le plus à gagner.", "m": 4},
      {"title": "Envie de mieux ?", "body": "{Ton_faible} a {note_faible}/20. Vois si l'appli a mieux à te proposer.", "m": 5},
      {"title": "Ta prochaine bonne trouvaille", "body": "Elle pourrait remplacer {ton_faible}. Jette un œil avant ton prochain achat.", "m": 6}
    ]$j$::jsonb),
    ('onboarding_no_scan', $j$[
      {"title": "{p}ton premier scan t'attend", "body": "Scanne le code-barres d'un produit de ta salle de bain : sa note en 10 secondes.", "m": 1},
      {"title": "Que vaut vraiment ta crème ?", "body": "{p}découvre sa note et si elle convient à ta peau.", "m": 2},
      {"title": "On regarde ton premier produit ?", "body": "Un scan suffit pour savoir s'il mérite sa place chez toi.", "m": 3},
      {"title": "Ton shampooing te va vraiment ?", "body": "{p}scanne-le et découvre sa note en 10 secondes.", "m": 4},
      {"title": "Avant ton prochain achat", "body": "Scanne le produit en magasin et sache tout de suite s'il vaut le coup.", "m": 5},
      {"title": "Fini les achats au hasard", "body": "{p}une note claire, en 10 secondes, avant de passer en caisse.", "m": 6},
      {"title": "Ton produit préféré, vraiment bon ?", "body": "Donne-lui 10 secondes : sa note va peut-être te surprendre.", "m": 7},
      {"title": "Bientôt plus de crème ?", "body": "Avant de racheter la même, regarde s'il y a mieux pour toi.", "m": 8},
      {"title": "{p}on commence par lequel ?", "body": "Ta crème, ton shampooing, ton gel douche : choisis, scanne, tu as sa note.", "m": 9},
      {"title": "Une promo te tente ?", "body": "La vraie bonne affaire, c'est le produit qui te va. Vérifie avant.", "m": 10},
      {"title": "Tout le monde en parle ?", "body": "{p}ce produit que tu vois partout, regarde s'il est fait pour toi.", "m": 11},
      {"title": "Le meilleur de ta salle de bain", "body": "Scanne deux ou trois produits et découvre lequel a la meilleure note.", "m": 12},
      {"title": "Pas le produit sous la main ?", "body": "Tape son nom dans l'appli, tu verras sa note aussi.", "m": 13},
      {"title": "Un cadeau beauté à faire ?", "body": "{p}choisis-en un bien noté, et fais plaisir.", "m": 14},
      {"title": "10 secondes, pas plus", "body": "{p}le temps de savoir si un produit est fait pour toi.", "m": 15},
      {"title": "Et le tien, il te va ?", "body": "Vois en un scan si le produit que tu utilises te convient.", "m": 16}
    ]$j$::jsonb),
    ('first_scan_next_step', $j$[
      {"title": "{p}bravo pour ton premier scan", "body": "{Ton_produit} a obtenu {note}/20. Scanne un 2e produit pour comparer.", "m": 1},
      {"title": "Et ton 2e produit ?", "body": "Compare avec {ton_produit} et garde le meilleur pour ta peau.", "m": 2},
      {"title": "{p}une note à battre", "body": "{Ton_produit} a {note}/20. Tu as mieux dans ta salle de bain ?", "m": 3},
      {"title": "Lequel vas-tu garder ?", "body": "Scanne un produit du même genre et garde le mieux noté.", "m": 4},
      {"title": "Pense à ton prochain achat", "body": "{p}avant de racheter {ton_produit}, regarde s'il y a mieux pour toi.", "m": 5, "deeplink": "/analyse/{last_analysis_id}"},
      {"title": "Un produit en magasin te tente ?", "body": "Scanne-le sur place : tu sais tout de suite s'il vaut le coup.", "m": 6},
      {"title": "Et le produit juste à côté ?", "body": "{p}dix secondes pour savoir s'il mérite sa place.", "m": 7},
      {"title": "On continue ?", "body": "{p}le prochain scan t'évitera peut-être un achat pour rien.", "m": 8},
      {"title": "Tes trois essentiels", "body": "Scanne encore deux produits et vois lesquels garder.", "m": 9},
      {"title": "Ton meilleur produit, c'est lequel ?", "body": "Il est peut-être chez toi, pas encore scanné.", "m": 10}
    ]$j$::jsonb),
    ('bad_score_alternatives', $j$[
      {"title": "{p}et s'il existait mieux ?", "body": "{Ton_produit} a {note}/20. Regarde ce qui existe pour le même usage.", "m": 1},
      {"title": "{Ton_produit} : {note}/20", "body": "{p}tu peux peut-être avoir mieux pour le même usage. Jette un œil.", "m": 2},
      {"title": "Ne rachète pas tout de suite", "body": "{p}vérifie d'abord s'il y a mieux que {ton_produit}.", "m": 3},
      {"title": "{note}/20, tu gardes ?", "body": "{Ton_produit} te plaît peut-être. Regarde quand même s'il y a mieux.", "m": 4},
      {"title": "Ton prochain achat peut être meilleur", "body": "Pars de {ton_produit} et cherche mieux pour toi.", "m": 5}
    ]$j$::jsonb),
    ('promesse_discovery', $j$[
      {"title": "{p}promesse tenue ?", "body": "Vérifie si {ton_produit} fait vraiment ce que la marque annonce.", "m": 1},
      {"title": "Anti-âge, hydratant… vraiment ?", "body": "Tu as analysé {analyses_txt} mais jamais vérifié une promesse. Essaie sur {ton_produit}.", "m": 2},
      {"title": "Belle promesse, mais vraie ?", "body": "{p}regarde si {ton_produit} la tient.", "m": 3},
      {"title": "Belle étiquette, bon produit ?", "body": "{p}vois si {ton_produit} tient parole.", "m": 4},
      {"title": "Un doute avant de racheter ?", "body": "Vérifie d'abord que {ton_produit} tient ses promesses.", "m": 5},
      {"title": "Tu y crois, toi ?", "body": "Le flacon promet beaucoup. Fais le test sur {ton_produit}.", "m": 6},
      {"title": "Simple pub ou vraie promesse ?", "body": "{p}pose la question sur {ton_produit}, la réponse peut te surprendre.", "m": 7},
      {"title": "Avant de conseiller {ton_produit}", "body": "{p}assure-toi que ses promesses sont tenues.", "m": 8}
    ]$j$::jsonb),
    ('routine_empty', $j$[
      {"title": "{p}et si tu créais ta routine ?", "body": "Ajoute {ton_produit} et tes autres produits : tout est rangé, avec les notes.", "m": 1},
      {"title": "Tes produits, au même endroit", "body": "Crée ta routine et vois si elle colle à tes objectifs.", "m": 2},
      {"title": "{p}le plus dur est fait", "body": "Tes produits sont déjà dans l'appli. Ajoute-les à ta routine, et tu les retrouves toujours.", "m": 3},
      {"title": "Ne rachète plus en double", "body": "Ajoute tes produits à ta routine : en magasin, tu sais ce que tu as déjà.", "m": 4},
      {"title": "Lequel changer en premier ?", "body": "{p}crée ta routine et repère le moins bien noté.", "m": 5},
      {"title": "Lesquels valent leur place ?", "body": "Range tes produits dans ta routine et fais le tri d'un coup d'œil.", "m": 6},
      {"title": "Ta salle de bain dans ta poche", "body": "{p}crée ta routine et emmène-la en magasin.", "m": 7},
      {"title": "Matin et soir, c'est clair", "body": "Range tes produits une fois, retrouve-les chaque jour.", "m": 8}
    ]$j$::jsonb),
    ('routine_thin', $j$[
      {"title": "{p}ta routine prend forme", "body": "Elle compte {produits_routine}. Ajoute les autres pour un bilan complet.", "m": 1},
      {"title": "Presque complète !", "body": "Ajoute tes autres produits pour savoir si ta routine te mène à tes objectifs.", "m": 2},
      {"title": "Il en manque, non ?", "body": "{p}ajoute ta crème, ton shampooing, ton gel douche, et vois lesquels garder.", "m": 3},
      {"title": "Du nouveau dans ta routine ?", "body": "Ajoute ton dernier achat et vois s'il a sa place.", "m": 4},
      {"title": "Lequel racheter, lequel laisser ?", "body": "{p}complète ta routine et décide en un coup d'œil.", "m": 5},
      {"title": "Plus elle est complète, mieux tu choisis", "body": "Ajoute un produit aujourd'hui : tu sauras quoi garder et quoi changer.", "m": 6}
    ]$j$::jsonb),
    ('advisor_discovery', $j$[
      {"title": "{p}une question beauté ?", "body": "Perle connaît ta peau et ta routine. Demande-lui un conseil personnalisé.", "m": 1},
      {"title": "Besoin d'un conseil ?", "body": "Demande à Perle quel produit choisir pour ta peau, elle répond en quelques secondes.", "m": 2},
      {"title": "Tu hésites entre deux produits ?", "body": "{p}demande à Perle lequel te va le mieux.", "m": 3},
      {"title": "Un conseil avant d'acheter", "body": "{p}dis à Perle ce que tu cherches, elle t'aide à choisir.", "m": 4},
      {"title": "Ta question beauté du moment ?", "body": "Pose-la à Perle, l'assistante de l'appli. Réponse en quelques secondes.", "m": 5}
    ]$j$::jsonb),
    ('goals_progress', $j$[
      {"title": "{p}où en sont tes objectifs ?", "body": "Découvre si ta routine couvre vraiment tes objectifs beauté.", "m": 1},
      {"title": "Ta routine te mène-t-elle au but ?", "body": "Mesure en un instant si tes produits servent tes objectifs.", "m": 2},
      {"title": "{p}et s'il manquait un seul produit ?", "body": "Vois ce que ta routine fait déjà pour toi, et ce qu'il reste à trouver.", "m": 3},
      {"title": "Peau, cheveux : tu avances ?", "body": "{p}regarde si tes produits vont dans le bon sens.", "m": 4},
      {"title": "Ton prochain achat, le bon", "body": "Regarde ce qu'il manque à ta routine avant d'acheter.", "m": 5}
    ]$j$::jsonb),
    ('power_user_upsell', $j$[
      {"title": "{p}{nb_analyses} analyses, bravo !", "body": "Avec Premium, vérifie tous tes autres produits et vois par quoi remplacer ceux qui ne te vont pas.", "m": 1},
      {"title": "Tu analyses beaucoup", "body": "{p}Premium vérifie tous tes produits et te montre quoi prendre à la place.", "m": 2},
      {"title": "{p}choisis bien à chaque fois", "body": "Avec Premium, tu sais quoi garder, quoi laisser et quoi prendre à la place.", "m": 3}
    ]$j$::jsonb),
    ('quiz_du_jour', $j$[
      {"title": "Quiz du jour", "body": "{question}", "m": 1},
      {"title": "{p}vrai ou faux ?", "body": "{question}", "m": 2}
    ]$j$::jsonb),
    ('ingredient_du_jour', $j$[
      {"title": "Ton prochain coup de cœur", "body": "{p}il est peut-être dans l'appli. Viens voir.", "m": 1, "deeplink": "/(tabs)"},
      {"title": "Avant de racheter ta crème", "body": "{p}regarde s'il y a mieux pour toi.", "m": 2},
      {"title": "Ton shampooing est bientôt fini ?", "body": "Avant de reprendre le même, vois s'il existe mieux pour tes cheveux.", "m": 3},
      {"title": "{p}fais le tri dans ta salle de bain", "body": "Garde les bons, repère ceux à remplacer.", "m": 4},
      {"title": "Tes pépites du jour", "body": "{p}viens découvrir des produits bien notés.", "m": 5, "deeplink": "/(tabs)"},
      {"title": "Un produit que tu adores ?", "body": "Vérifie sa note. S'il est bon, rachète-le l'esprit tranquille.", "m": 6},
      {"title": "Tu craques facilement ?", "body": "{p}regarde la note avant de payer, tu choisiras mieux.", "m": 7},
      {"title": "Un produit qui dort au placard ?", "body": "Scanne-le : il mérite peut-être une deuxième chance.", "m": 8},
      {"title": "Ton gel douche, choisi au hasard ?", "body": "{p}vois en 10 secondes s'il est bien noté.", "m": 9},
      {"title": "On te demande conseil ?", "body": "Scanne le produit et donne la réponse en 10 secondes.", "m": 10},
      {"title": "{p}trouve mieux, sans chercher", "body": "Un scan, et tu vois s'il existe un produit mieux noté.", "m": 11},
      {"title": "Qui a la meilleure note à la maison ?", "body": "Scanne un produit de chacun et compare.", "m": 12},
      {"title": "Envie de changer de crème ?", "body": "{p}pars de la tienne et cherche mieux pour toi.", "m": 13},
      {"title": "Ta trousse de toilette idéale", "body": "Scanne tes produits et n'emmène que les meilleurs.", "m": 14},
      {"title": "En rayon, tu hésites ?", "body": "Scanne les deux. La réponse est là en quelques secondes.", "m": 15},
      {"title": "Ton déodorant te convient ?", "body": "{p}scanne-le et découvre sa note.", "m": 16}
    ]$j$::jsonb),
    ('bad_score_24h', $j$[
      {"title": "{Ton_produit} : {note}/20", "body": "{p}pas terrible. Regarde s'il existe mieux pour le même usage.", "m": 1},
      {"title": "{p}il y a peut-être mieux", "body": "{Ton_produit} n'a que {note}/20. Regarde ce que l'appli te propose.", "m": 2},
      {"title": "Encore le temps de changer d'avis", "body": "{p}regarde s'il y a mieux que {ton_produit}.", "m": 3}
    ]$j$::jsonb),
    ('credits_unused', $j$[
      {"title": "{p}un produit à vérifier ?", "body": "Avant de l'acheter, regarde s'il est fait pour toi. C'est le moment.", "m": 1},
      {"title": "Un doute devant un rayon ?", "body": "Scanne le produit : sa note s'affiche en 10 secondes.", "m": 2},
      {"title": "Des courses aujourd'hui ?", "body": "{p}scanne avant d'acheter et repars avec le bon.", "m": 3},
      {"title": "Celui-là ou l'autre ?", "body": "Scanne les deux, prends le mieux noté.", "m": 4},
      {"title": "Bientôt à sec ?", "body": "{p}avant de racheter {ton_produit}, regarde si tu peux trouver mieux.", "m": 5, "deeplink": "/analyse/{last_analysis_id}"},
      {"title": "Ton panier en ligne est plein ?", "body": "Tape le nom des produits dans l'appli avant de valider.", "m": 6},
      {"title": "Petite pause beauté", "body": "{p}un produit te tente ? Vois sa note avant de craquer.", "m": 7},
      {"title": "Vu dans une vidéo ?", "body": "Avant de le commander, vérifie s'il te convient vraiment.", "m": 8},
      {"title": "{p}ne l'achète pas pour rien", "body": "Dix secondes pour savoir s'il te va.", "m": 9},
      {"title": "Le bon produit du premier coup", "body": "{p}scanne, compare, choisis.", "m": 10},
      {"title": "Ta prochaine bonne surprise", "body": "Un produit de ta salle de bain est peut-être mieux noté que tu ne crois.", "m": 11}
    ]$j$::jsonb),
    ('seasonal_spf', $j$[
      {"title": "Soleil : tu as la bonne crème ?", "body": "{p}vérifie sa note avant de sortir.", "m": 1},
      {"title": "Ta crème solaire est-elle faite pour toi ?", "body": "Scanne-la et découvre sa note en 10 secondes.", "m": 2},
      {"title": "Ta crème solaire est bientôt finie ?", "body": "{p}regarde s'il y a mieux avant de racheter la même.", "m": 3}
    ]$j$::jsonb),
    ('routine_soir', $j$[
      {"title": "{p}ta routine du soir", "body": "2 minutes pour toi avant de dormir. Tes produits sont prêts.", "m": 1},
      {"title": "C'est l'heure de ta routine", "body": "Tes soins du soir t'attendent, dans l'ordre.", "m": 2},
      {"title": "{p}ton moment à toi", "body": "Retrouve ta routine du soir et profite.", "m": 3},
      {"title": "Journée finie ?", "body": "{p}deux minutes pour toi, et au lit.", "m": 4},
      {"title": "Ta routine t'attend", "body": "Tout est rangé, il n'y a plus qu'à suivre.", "m": 5},
      {"title": "{p}on ralentit un peu ?", "body": "Ta routine du soir est là.", "m": 6},
      {"title": "Le meilleur moment de la soirée", "body": "Tes produits, dans l'ordre, sans réfléchir.", "m": 7},
      {"title": "Avant de poser le téléphone", "body": "{p}un coup d'œil à ta routine du soir.", "m": 8},
      {"title": "Petit rituel du soir", "body": "Quelques minutes pour toi. Tes produits sont là.", "m": 9},
      {"title": "{p}ta pause du soir", "body": "Ouvre ta routine et laisse-toi guider.", "m": 10},
      {"title": "Un produit bientôt vide ?", "body": "Regarde ta routine ce soir et prépare ton prochain achat.", "m": 11},
      {"title": "Ce soir, fais simple", "body": "{p}suis ta routine, étape par étape.", "m": 12},
      {"title": "Prends soin de toi ce soir", "body": "Ta routine est à portée de main.", "m": 13},
      {"title": "Nouveau produit à tester ce soir ?", "body": "{p}ajoute-le d'abord à ta routine.", "m": 14},
      {"title": "La journée est derrière toi", "body": "Place à ta routine du soir.", "m": 15}
    ]$j$::jsonb)
  ) as n(key, variants)
 where s.key = n.key;

-- L'ingrédient du jour devient un conseil du jour : même clé, mêmes jours, aucun ingrédient.
update cosme_check.notification_scenarios
   set label = 'Conseil du jour', description = 'Contenu quotidien de secours (jours impairs).', deeplink = '/(tabs)/scan?mode=barcode'
 where key = 'ingredient_du_jour';

commit;
