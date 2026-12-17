-- Alerte Supabase du 15/12/2026 (rls_disabled_in_public) : deux tables de
-- sauvegarde du catalogue étaient lisibles avec la clé publique de l'app.
-- Aucun code de l'app ni du site ne les lit ; service_role garde son accès.
alter table cosme_check.catalog_score_backup_20260727 enable row level security;
alter table cosme_check.catalog_category_backup enable row level security;
revoke all on cosme_check.catalog_score_backup_20260727, cosme_check.catalog_category_backup from anon, authenticated;
