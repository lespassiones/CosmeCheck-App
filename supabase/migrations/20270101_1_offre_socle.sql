-- ═══════════════════════════════════════════════════════════════════════════
-- Offre « gratuit serré », 1 sur 2 : LE SOCLE (31/12/2026)
-- APPLIQUÉ le 01/01/2027 au matin, avant l'envoi de la 1.0.11.
--
-- N'enlève rien et ne change rien pour personne tant que la nouvelle version
-- n'est pas installée : trois réglages en plus, une table, une fonction, un index.
-- Retour arrière : ../en-attente/offre_1_retour_arriere.sql
-- ═══════════════════════════════════════════════════════════════════════════
begin;

-- Un verrou qui n'arrive pas vite, et on abandonne : on ne bloque pas l'appli.
set local lock_timeout = '3s';

-- ── 1. Trois réglages qu'on change sans nouvelle version ───────────────────
alter table cosme_check.app_config
  add column if not exists free_replacements integer not null default 1,
  add column if not exists paywall_return_days integer not null default 7,
  -- 0 jusqu'à la bascule : l'appli annonce ce nombre, et rien n'est versé avant elle.
  add column if not exists free_welcome_credits integer not null default 0;

alter table cosme_check.app_config
  drop constraint if exists app_config_free_replacements_chk,
  drop constraint if exists app_config_paywall_return_days_chk,
  drop constraint if exists app_config_free_welcome_credits_chk;
alter table cosme_check.app_config
  add constraint app_config_free_replacements_chk check (free_replacements between -1 and 1000),
  -- Jamais 0 : l'offre s'ouvrirait toute seule à chaque visite.
  add constraint app_config_paywall_return_days_chk check (paywall_return_days between 1 and 3650),
  add constraint app_config_free_welcome_credits_chk check (free_welcome_credits between 0 and 50);

comment on column cosme_check.app_config.free_replacements is
  'Remplaçants offerts par compte gratuit, une fois pour toutes. -1 = ouverts à tout le monde.';
comment on column cosme_check.app_config.paywall_return_days is
  'Jours au moins entre deux offres qui s''ouvrent toutes seules au retour dans l''appli.';
comment on column cosme_check.app_config.free_welcome_credits is
  'Crédits versés une seule fois à la création du compte. 0 tant que la bascule n''est pas passée (offre_2_bascule.sql).';

-- Mêmes clés qu'avant, trois de plus à la fin. Les anciennes versions et le site
-- lisent les leurs et ignorent le reste.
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
    'maintenance_message', c.maintenance_message,
    'free_replacements', c.free_replacements,
    'paywall_return_days', c.paywall_return_days,
    'free_welcome_credits', c.free_welcome_credits
  ) FROM cosme_check.app_config c WHERE c.id = 1;
$function$;

-- ── 2. Qui a déjà reçu son remplaçant offert, et sur quel produit ──────────
create table if not exists cosme_check.replacement_unlocks (
  user_id    uuid        not null references auth.users(id) on delete cascade,
  ean13      text        not null check (ean13 ~ '^[0-9]{13,14}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, ean13)
);
comment on table cosme_check.replacement_unlocks is
  'Remplaçants offerts déjà utilisés, un par produit. Écrit seulement par cosme_check_replacement_access.';

alter table cosme_check.replacement_unlocks enable row level security;
drop policy if exists replacement_unlocks_select_own on cosme_check.replacement_unlocks;
create policy replacement_unlocks_select_own on cosme_check.replacement_unlocks
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on table cosme_check.replacement_unlocks from public, anon, authenticated;
grant select on table cosme_check.replacement_unlocks to authenticated;
grant all on table cosme_check.replacement_unlocks to service_role;

-- L'appli calcule la liste des remplaçants ; la base décide si la personne peut
-- la voir. `p_claim` : l'appli AFFICHE le remplaçant offert, on le note.
create or replace function public.cosme_check_replacement_access(p_ean text, p_claim boolean default false)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'cosme_check', 'pg_temp'
as $function$
declare
  v_user  uuid := auth.uid();
  v_ean   text := regexp_replace(coalesce(p_ean, ''), '\D', '', 'g');
  v_claim boolean := coalesce(p_claim, false);
  v_tier  text;
  v_total integer;
  v_used  integer;
  v_mine  boolean;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'error', 'unauthenticated');
  end if;
  -- 8, 12, 13 ou 14 chiffres : le même produit garde le même code, complété à 13.
  if length(v_ean) not between 8 and 14 then
    return jsonb_build_object('ok', false, 'error', 'invalid_ean');
  end if;
  v_ean := lpad(v_ean, greatest(13, length(v_ean)), '0');

  -- Deux appels en même temps ne doivent jamais en offrir deux.
  if v_claim then
    perform pg_advisory_xact_lock(hashtextextended('cosme_check.replacement:' || v_user::text, 0));
  end if;

  select up.tier into v_tier from cosme_check.user_profiles up where up.id = v_user;
  select c.free_replacements into v_total from cosme_check.app_config c where c.id = 1;
  v_total := coalesce(v_total, 1);
  select count(*)::int, coalesce(bool_or(r.ean13 = v_ean), false)
    into v_used, v_mine
    from cosme_check.replacement_unlocks r where r.user_id = v_user;

  if coalesce(v_tier, 'free') <> 'free' then
    return jsonb_build_object('ok', true, 'access', 'all', 'why', 'premium', 'free_total', v_total, 'free_used', v_used);
  end if;
  if v_total < 0 then
    return jsonb_build_object('ok', true, 'access', 'all', 'why', 'open', 'free_total', v_total, 'free_used', v_used);
  end if;
  if v_mine then
    return jsonb_build_object('ok', true, 'access', 'one', 'why', 'already', 'free_total', v_total, 'free_used', v_used);
  end if;
  if v_used >= v_total then
    return jsonb_build_object('ok', true, 'access', 'none', 'why', 'used', 'free_total', v_total, 'free_used', v_used);
  end if;
  if not v_claim then
    return jsonb_build_object('ok', true, 'access', 'none', 'why', 'free_available', 'free_total', v_total, 'free_used', v_used);
  end if;

  insert into cosme_check.replacement_unlocks (user_id, ean13) values (v_user, v_ean);
  return jsonb_build_object('ok', true, 'access', 'one', 'why', 'claimed', 'free_total', v_total, 'free_used', v_used + 1);
end;
$function$;

comment on function public.cosme_check_replacement_access(text, boolean) is
  'Dit si la personne connectée peut voir les remplaçants d''un produit ; note son remplaçant offert quand p_claim est vrai.';

revoke all on function public.cosme_check_replacement_access(text, boolean) from public, anon, authenticated;
grant execute on function public.cosme_check_replacement_access(text, boolean) to authenticated, service_role;

-- ── 3. L'historique des scans rapides ──────────────────────────────────────
-- La personne lit déjà ses propres scans (règle scan_events_select_own). Cet
-- index les rend du plus récent au plus ancien sans relire toute la table.
create index if not exists idx_scan_events_user_created
  on cosme_check.scan_events (user_id, created_at desc);
comment on table cosme_check.scan_events is
  'Un scan ou une recherche, daté. Depuis la 1.0.11, la personne y lit son historique de scans : ne pas effacer avant 12 mois.';

-- L'API relit la liste des fonctions (PostgREST).
notify pgrst, 'reload schema';

commit;
