-- Retour arrière de offre_2_bascule.sql : le gratuit revient à 5 produits par semaine.
-- Pour desserrer seulement, une ligne suffit (2 par semaine) :
--   update cosme_check.credit_tiers set credit_amount = 2, updated_at = now() where tier = 'free';
begin;
set local lock_timeout = '3s';

update cosme_check.credit_tiers
   set credit_amount = 5, renewal_period = 'weekly', renewal_interval_days = 7, updated_at = now()
 where tier = 'free';

-- Plus de versement pour les nouveaux comptes. Les crédits déjà versés restent aux personnes.
drop trigger if exists trg_credits_bienvenue on cosme_check.user_profiles;
drop function if exists cosme_check.verse_credits_bienvenue();
-- L'appli ne les annonce plus non plus.
update cosme_check.app_config set free_welcome_credits = 0 where id = 1;

-- Les textes des notifications tels qu'ils étaient le 31/12/2026.
update cosme_check.notification_scenarios s
   set variants = n.variants, updated_at = now()
  from (values
    ('advisor_discovery', $j$[{"body": "Le Beauty Advisor connaît ta peau et ta routine. Demande-lui un conseil personnalisé.", "title": "{p}une question beauté ?"}, {"body": "Demande au Beauty Advisor quel produit choisir pour ta peau, il répond en quelques secondes.", "title": "Besoin d'un conseil ?"}]$j$::jsonb),
    ('bad_score_24h', $j$[{"body": "{p}pas terrible. Voici des alternatives mieux notées pour le même usage.", "title": "« {produit} » : {note}/20"}, {"body": "« {produit} » n'a que {note}/20. Découvre des produits plus sains, même catégorie.", "title": "{p}on a trouvé mieux"}]$j$::jsonb),
    ('bad_score_alternatives', $j$[{"body": "« {produit} » a {note}/20. Découvre des alternatives mieux notées pour le même usage.", "title": "{p}on a trouvé mieux"}, {"body": "{p}des produits plus sains existent pour le même usage. Jette un œil.", "title": "« {produit} » : {note}/20"}]$j$::jsonb),
    ('credits_unused', $j$[{"body": "Un produit à vérifier avant de l'acheter ? C'est le moment.", "title": "{p}tes {credits} analyses du jour sont prêtes"}, {"body": "{credits} analyses gratuites aujourd'hui. Scanne un produit en 10 secondes.", "title": "Tes crédits sont rechargés"}]$j$::jsonb),
    ('power_user_upsell', $j$[{"body": "Passe Premium : 50 analyses par jour au lieu de 5.", "title": "{p}{nb_analyses} analyses, bravo !"}, {"body": "{p}avec Premium, tu as 50 analyses par jour pour tout vérifier.", "title": "Tu analyses beaucoup"}]$j$::jsonb),
    ('routine_empty', $j$[{"body": "Ajoute « {produit} » et tes autres produits : on repère les incompatibilités.", "title": "{p}et si tu créais ta routine ?"}, {"body": "Crée ta routine et vois si elle colle à tes objectifs.", "title": "Tes produits, au même endroit"}]$j$::jsonb),
    ('routine_weak_product', $j$[{"body": "Seulement {note_faible}/20. On te propose mieux, même usage.", "title": "{p}« {produit_faible} » plombe ta routine"}, {"body": "« {produit_faible} » : {note_faible}/20. Regarde les alternatives mieux notées.", "title": "Un produit de ta routine est à revoir"}]$j$::jsonb)
  ) as n(key, variants)
 where s.key = n.key;

commit;
