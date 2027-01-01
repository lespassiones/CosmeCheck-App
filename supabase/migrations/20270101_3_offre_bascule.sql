-- ═══════════════════════════════════════════════════════════════════════════
-- Offre « gratuit serré », 2 sur 2 : LA BASCULE (31/12/2026)
-- APPLIQUÉE le 01/01/2027 à 23 h 53, la 1.0.12 lue en ligne chez Google.
--
-- Ce qui change pour une personne en gratuit :
--   avant  5 produits vérifiés par semaine ;
--   après  3 produits la première semaine (1 + 2 offerts), puis 1 par semaine.
-- Les anciens comptes gratuits reçoivent eux aussi les 2 crédits, une seule fois,
-- et gardent tout ce qu'ils ont déjà analysé. Premium ne change pas (50 par jour).
--
-- À passer de préférence un lundi matin : la semaine de crédits commence ce jour-là,
-- personne ne perd de crédits en cours de semaine.
-- Peut être relancée sans risque : aucun versement ne se fait deux fois.
-- Retour arrière : ../en-attente/offre_2_retour_arriere.sql
-- ═══════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '3s';

do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'cosme_check' and table_name = 'app_config' and column_name = 'free_welcome_credits'
  ) then
    raise exception 'Appliquer d''abord offre_1_socle.sql';
  end if;
end $$;

-- ── 1. Le palier gratuit ───────────────────────────────────────────────────
update cosme_check.credit_tiers
   set credit_amount = 1, renewal_period = 'weekly', renewal_interval_days = 7, updated_at = now()
 where tier = 'free';

-- ── 2. Le versement de bienvenue, une seule fois par compte ────────────────
-- Le nombre que l'appli annonce (« 3 réponses la première semaine ») arrive avec le
-- versement, jamais avant. Réglé à la main entre-temps : on le garde.
update cosme_check.app_config set free_welcome_credits = 2 where id = 1 and free_welcome_credits = 0;

-- La base elle-même refuse un deuxième versement, quoi qu'on relance.
create unique index if not exists credit_grants_bienvenue_unique
  on cosme_check.credit_grants (user_id) where grant_type = 'welcome';

create or replace function cosme_check.verse_credits_bienvenue()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'cosme_check', 'pg_temp'
as $function$
declare
  v_montant integer;
begin
  -- Un versement raté ne doit jamais empêcher une inscription.
  begin
    select c.free_welcome_credits into v_montant from cosme_check.app_config c where c.id = 1;
    if coalesce(v_montant, 0) > 0 then
      insert into cosme_check.credit_grants (user_id, amount, remaining, note, created_by, grant_type)
      values (new.id, v_montant, v_montant, 'Bienvenue', 'offre_2027', 'welcome')
      on conflict (user_id) where grant_type = 'welcome' do nothing;
    end if;
  exception when others then
    raise warning 'crédits de bienvenue non versés : %', sqlerrm;
  end;
  return null;
end;
$function$;
revoke all on function cosme_check.verse_credits_bienvenue() from public, anon, authenticated;

drop trigger if exists trg_credits_bienvenue on cosme_check.user_profiles;
create trigger trg_credits_bienvenue
  after insert on cosme_check.user_profiles
  for each row when (new.tier = 'free')
  execute function cosme_check.verse_credits_bienvenue();

-- Les comptes gratuits d'avant : le même versement, une fois.
insert into cosme_check.credit_grants (user_id, amount, remaining, note, created_by, grant_type)
select up.id, c.free_welcome_credits, c.free_welcome_credits, 'Nouvelle version', 'offre_2027', 'welcome'
  from cosme_check.user_profiles up
 cross join cosme_check.app_config c
 where c.id = 1 and c.free_welcome_credits > 0 and up.tier = 'free'
on conflict (user_id) where grant_type = 'welcome' do nothing;

-- ── 3. Les notifications automatiques qui diraient faux ────────────────────
-- Texte seulement : mêmes personnes, mêmes heures, même fréquence, rien de plus envoyé.
-- « 5 par jour », « crédits rechargés », « incompatibilités », « on a trouvé mieux » :
-- faux avec cette offre, ou jamais vérifié avant l'envoi. « Beauty Advisor » devient
-- « Perle », le nom qu'elle porte maintenant dans l'appli.
update cosme_check.notification_scenarios s
   set variants = n.variants, updated_at = now()
  from (values
    ('advisor_discovery', $j$[
      {"title": "{p}une question beauté ?", "body": "Perle connaît ta peau et ta routine. Demande-lui un conseil."},
      {"title": "Besoin d'un conseil ?", "body": "Demande à Perle quel produit choisir pour ta peau, elle répond en quelques secondes."}
    ]$j$::jsonb),
    ('credits_unused', $j$[
      {"title": "Un doute devant un rayon ?", "body": "Scanne le produit : sa note et ses ingrédients en 10 secondes."},
      {"title": "{p}un produit à vérifier ?", "body": "Sa note et sa composition s'affichent en 10 secondes."}
    ]$j$::jsonb),
    ('power_user_upsell', $j$[
      {"title": "{p}{nb_analyses} analyses, bravo !", "body": "Avec Premium, vérifie tous les autres et vois par quoi remplacer ceux qui ne te vont pas."},
      {"title": "Tu analyses beaucoup", "body": "{p}Premium vérifie tous tes produits et te montre quoi prendre à la place."}
    ]$j$::jsonb),
    ('routine_empty', $j$[
      {"title": "{p}et si tu créais ta routine ?", "body": "Ajoute « {produit} » et tes autres produits : tout est rangé, avec leurs notes."},
      {"title": "Tes produits, au même endroit", "body": "Crée ta routine et vois si elle colle à tes objectifs."}
    ]$j$::jsonb),
    ('routine_weak_product', $j$[
      {"title": "{p}« {produit_faible} » plombe ta routine", "body": "Seulement {note_faible}/20. Regarde pourquoi, et s'il existe mieux pour le même usage."},
      {"title": "Un produit de ta routine est à revoir", "body": "« {produit_faible} » : {note_faible}/20. Regarde ce qui le pénalise."}
    ]$j$::jsonb),
    ('bad_score_alternatives', $j$[
      {"title": "{p}et s'il existait mieux ?", "body": "« {produit} » a {note}/20. Regarde s'il existe mieux pour le même usage."},
      {"title": "« {produit} » : {note}/20", "body": "{p}regarde ce qui le pénalise, et s'il existe mieux pour le même usage."}
    ]$j$::jsonb),
    ('bad_score_24h', $j$[
      {"title": "« {produit} » : {note}/20", "body": "{p}pas terrible. Regarde pourquoi, et s'il existe mieux pour le même usage."},
      {"title": "{p}et s'il existait mieux ?", "body": "« {produit} » n'a que {note}/20. Regarde s'il existe mieux dans la même catégorie."}
    ]$j$::jsonb)
  ) as n(key, variants)
 where s.key = n.key;

commit;
