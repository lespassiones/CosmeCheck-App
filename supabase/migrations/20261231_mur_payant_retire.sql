-- Mur payant retire (decision de Brian du 31/12/2026) : plus aucun compte n'est enferme sur le paywall.
--
-- Les versions 1.0.8 a 1.0.10 deja installees posent la marque `preferences.hard_paywall = true` a la fin du
-- parcours d'un compte neuf, puis ne montrent plus que le paywall. Ce declencheur remet la marque a faux au moment
-- de l'ecriture, et l'appli relit la ligne enregistree : le compte s'ouvre, quelle que soit la version du telephone.
-- Rien d'autre ne bouge (ni palier, ni credits, ni achat).
--
-- Retour arriere :
--   drop trigger if exists trg_retire_mur_payant on cosme_check.user_profiles;
--   drop function if exists cosme_check.retire_mur_payant();
-- (les comptes liberes le 31/12/2026 sont notes dans C:\Chantier\cosmecheck-conversion\sauvegarde\)
create or replace function cosme_check.retire_mur_payant()
 returns trigger
 language plpgsql
 set search_path to 'cosme_check', 'pg_temp'
as $function$
begin
  if new.preferences->'hard_paywall' = 'true'::jsonb then
    new.preferences := jsonb_set(new.preferences, '{hard_paywall}', 'false'::jsonb);
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_retire_mur_payant on cosme_check.user_profiles;
create trigger trg_retire_mur_payant
  before insert or update of preferences on cosme_check.user_profiles
  for each row execute function cosme_check.retire_mur_payant();
