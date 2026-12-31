-- Retour arrière de offre_1_socle.sql. À n'appliquer que si plus aucune version en
-- ligne n'appelle cosme_check_replacement_access (elle retomberait sur sa mémoire locale).
-- Les remplaçants offerts déjà notés sont gardés à part : rien n'est perdu.
begin;
set local lock_timeout = '3s';

create or replace function public.cosme_check_get_app_config()
 returns jsonb
 language sql
 security definer
 set search_path to 'cosme_check', 'public'
as $function$
  SELECT jsonb_build_object(
    'signups_open', c.signups_open,
    'flag_deep_search', c.flag_deep_search,
    'flag_suggestions', c.flag_suggestions,
    'flag_advisor', c.flag_advisor,
    'flag_public_share', c.flag_public_share,
    'flag_routine_reorganize', c.flag_routine_reorganize,
    'flag_conflicts', c.flag_conflicts,
    'flag_skin_score', c.flag_skin_score,
    'flag_weekly_picks', c.flag_weekly_picks,
    'notif_reminders_enabled', c.notif_reminders_enabled,
    'notif_bilan_weekday', c.notif_bilan_weekday,
    'notif_bilan_hour', c.notif_bilan_hour,
    'notif_conflict_alerts', c.notif_conflict_alerts,
    'maintenance_mode', c.maintenance_mode,
    'maintenance_message', c.maintenance_message
  ) FROM cosme_check.app_config c WHERE c.id = 1;
$function$;

drop function if exists public.cosme_check_replacement_access(text, boolean);
alter table if exists cosme_check.replacement_unlocks rename to replacement_unlocks_retire;
revoke all on table cosme_check.replacement_unlocks_retire from anon, authenticated;

alter table cosme_check.app_config
  drop column if exists free_replacements,
  drop column if exists paywall_return_days,
  drop column if exists free_welcome_credits;

drop index if exists cosme_check.idx_scan_events_user_created;
comment on table cosme_check.scan_events is null;
notify pgrst, 'reload schema';
commit;
