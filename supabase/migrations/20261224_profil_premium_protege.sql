-- Un compte connecte pouvait modifier son propre statut Premium : la policy « user updates own profile »
-- ne regarde que l'identifiant, et le role authenticated a UPDATE sur toutes les colonnes.
-- Ces colonnes ne bougent plus que par le serveur (webhook RevenueCat, subscription-sync, admin : service_role ou
-- fonctions SECURITY DEFINER). Pour un compte connecte, l'ancienne valeur est gardee sans erreur : les anciennes
-- versions de l'appli, qui renvoient parfois toute la ligne, continuent de marcher.
CREATE OR REPLACE FUNCTION cosme_check.protege_abonnement()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'cosme_check', 'pg_temp'
AS $function$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.tier := 'free';
    new.suspended_at := null;
    new.stripe_customer_id := null;
    new.stripe_subscription_id := null;
    new.stripe_price_id := null;
    new.subscription_status := null;
    new.trial_end := null;
    new.current_period_start := null;
    new.current_period_end := null;
  else
    new.id := old.id;
    new.tier := old.tier;
    new.suspended_at := old.suspended_at;
    new.stripe_customer_id := old.stripe_customer_id;
    new.stripe_subscription_id := old.stripe_subscription_id;
    new.stripe_price_id := old.stripe_price_id;
    new.subscription_status := old.subscription_status;
    new.trial_end := old.trial_end;
    new.current_period_start := old.current_period_start;
    new.current_period_end := old.current_period_end;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$function$;

DROP TRIGGER IF EXISTS trg_protege_abonnement ON cosme_check.user_profiles;
CREATE TRIGGER trg_protege_abonnement
  BEFORE INSERT OR UPDATE ON cosme_check.user_profiles
  FOR EACH ROW EXECUTE FUNCTION cosme_check.protege_abonnement();
