-- Relais OpenAI -> Claude : interrupteur pour les demandes qui portent des
-- données de la personne (profil, restrictions, messages à l'Advisor).
-- Ouvert à la demande de Brian (27/12/2026). Pour refermer sans rien redéployer :
--   update cosme_check.app_config set ia_secours_personnel = false where id = 1;
-- Les demandes sur les produits (étiquette, INCI, recherche) ne sont pas
-- concernées. Pour tout couper : supabase secrets unset ANTHROPIC_API_KEY.
alter table cosme_check.app_config
  add column if not exists ia_secours_personnel boolean not null default false;

update cosme_check.app_config set ia_secours_personnel = true where id = 1;
