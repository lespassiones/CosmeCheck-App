-- Une réponse de Perle est RÉSERVÉE avant l'appel à l'IA, puis gardée si la réponse arrive
-- ou rendue si elle échoue. Une fonction coupée en plein appel ne dit rien : sa réservation
-- a une heure limite, et la réponse revient toute seule à la lecture ou au débit suivant.
--
-- APPLIQUÉ le 01/01/2027 au soir, AVANT de mettre en ligne les sept fonctions qui s'en servent.
-- Retour arrière : ../en-attente/reponses_1_retour_arriere.sql, après avoir remis les sept fonctions d'avant.
-- Les applis installées ne voient rien changer : cosme_check_consume_credit et
-- cosme_check_get_credits gardent leur nom, leurs paramètres, leurs droits et leur réponse.

begin;

create table if not exists cosme_check.credit_reservations (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  feature     text not null,
  -- Ce qui est payé (une analyse…). NULL : chaque appel se paie (un message à Perle).
  ref         text,
  status      text not null default 'reserved' check (status in ('reserved', 'settled', 'released')),
  -- D'où vient la réponse, pour la rendre au même endroit.
  day         date not null,
  from_period integer not null default 0,
  from_grants jsonb not null default '[]'::jsonb,
  -- Pourquoi elle a été rendue : 'echec' ou 'coupure'.
  reason      text,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  closed_at   timestamptz
);

-- Jamais deux réponses en cours ou payées pour la même chose.
create unique index if not exists credit_reservations_une_par_ref
  on cosme_check.credit_reservations (user_id, feature, ref)
  where ref is not null and status in ('reserved', 'settled');
create index if not exists credit_reservations_en_cours
  on cosme_check.credit_reservations (user_id, expires_at) where status = 'reserved';

alter table cosme_check.credit_reservations enable row level security;
revoke all on cosme_check.credit_reservations from public, anon, authenticated;
grant all on cosme_check.credit_reservations to service_role;

-- Un seul mouvement de réponses à la fois par personne, minuit compris.
create or replace function cosme_check.credit_lock(p_user uuid) returns void
language sql security definer set search_path to 'cosme_check', 'public' as $$
  select pg_advisory_xact_lock(hashtextextended('credits:' || p_user::text, 0));
$$;

-- Le débit d'avant, mot pour mot (période puis versements), qui dit en plus où il a pris.
create or replace function cosme_check.credit_take(p_user uuid, p_count integer) returns jsonb
language plpgsql security definer set search_path to 'cosme_check', 'public' as $$
declare
  v_limit int; v_period text; v_interval int; v_src text;
  v_pstart date; v_used int; v_bonus int; v_need int; v_from_period int; v_take int;
  v_grants jsonb := '[]'::jsonb;
  g record;
begin
  perform cosme_check.credit_lock(p_user);

  select credit_amount, renewal_period, renewal_interval_days, source
    into v_limit, v_period, v_interval, v_src
    from cosme_check.credit_config_for(p_user);
  if v_limit is null then v_limit := 5; v_period := 'daily'; v_interval := 1; end if;
  v_pstart := cosme_check.credit_period_start(v_period, current_date);

  insert into cosme_check.user_credits(user_id, day) values (p_user, current_date)
    on conflict (user_id, day) do nothing;
  perform 1 from cosme_check.user_credits where user_id = p_user and day = current_date for update;

  select coalesce(sum(uc.used), 0) into v_used from cosme_check.user_credits uc
    where uc.user_id = p_user and uc.day >= v_pstart;
  select coalesce(sum(cg.remaining), 0) into v_bonus from cosme_check.credit_grants cg
    where cg.user_id = p_user and cg.remaining > 0;

  if (greatest(0, v_limit - v_used) + v_bonus) < p_count then
    return jsonb_build_object('state', jsonb_build_object('ok', false, 'used', v_used, 'limit', v_limit,
      'remaining', greatest(0, v_limit - v_used) + v_bonus, 'bonus', v_bonus, 'renewal_period', v_period));
  end if;

  v_from_period := least(p_count, greatest(0, v_limit - v_used));
  if v_from_period > 0 then
    update cosme_check.user_credits set used = used + v_from_period
      where user_id = p_user and day = current_date;
  end if;

  v_need := p_count - v_from_period;
  for g in select id, remaining from cosme_check.credit_grants
    where user_id = p_user and remaining > 0 order by created_at asc for update
  loop
    exit when v_need <= 0;
    v_take := least(g.remaining, v_need);
    update cosme_check.credit_grants set remaining = remaining - v_take where id = g.id;
    v_grants := v_grants || jsonb_build_object('id', g.id, 'n', v_take);
    v_need := v_need - v_take;
  end loop;

  select coalesce(sum(uc.used), 0) into v_used from cosme_check.user_credits uc
    where uc.user_id = p_user and uc.day >= v_pstart;
  select coalesce(sum(cg.remaining), 0) into v_bonus from cosme_check.credit_grants cg
    where cg.user_id = p_user and cg.remaining > 0;

  return jsonb_build_object(
    'state', jsonb_build_object('ok', true, 'used', v_used, 'limit', v_limit,
      'remaining', greatest(0, v_limit - v_used) + v_bonus, 'bonus', v_bonus,
      'renewal_period', v_period, 'from_bonus', v_from_period < p_count),
    'from_period', v_from_period, 'from_grants', v_grants);
end;
$$;

-- Rend une réservation en cours. Ne fait rien si elle est déjà gardée ou déjà rendue.
create or replace function cosme_check.credit_give_back(p_id uuid, p_reason text) returns boolean
language plpgsql security definer set search_path to 'cosme_check', 'public' as $$
declare r cosme_check.credit_reservations;
begin
  update cosme_check.credit_reservations set status = 'released', reason = p_reason, closed_at = now()
    where id = p_id and status = 'reserved' returning * into r;
  if not found then return false; end if;
  update cosme_check.user_credits set used = greatest(0, used - r.from_period)
    where user_id = r.user_id and day = r.day and r.from_period > 0;
  update cosme_check.credit_grants cg set remaining = least(cg.amount, cg.remaining + (t->>'n')::int)
    from jsonb_array_elements(r.from_grants) t
    where cg.id = (t->>'id')::bigint and cg.user_id = r.user_id;
  return true;
end;
$$;

-- Les appels coupés net : leur heure limite est passée, la réponse revient.
create or replace function cosme_check.credit_sweep(p_user uuid) returns void
language plpgsql security definer set search_path to 'cosme_check', 'public' as $$
declare v_id uuid;
begin
  if current_setting('transaction_read_only') = 'on' then return; end if;
  if not exists (select 1 from cosme_check.credit_reservations
    where user_id = p_user and status = 'reserved' and expires_at < now()) then return; end if;
  perform cosme_check.credit_lock(p_user);
  for v_id in select id from cosme_check.credit_reservations
    where user_id = p_user and status = 'reserved' and expires_at < now()
  loop
    perform cosme_check.credit_give_back(v_id, 'coupure');
  end loop;
end;
$$;

-- state : 'reserved' (à garder ou à rendre), 'paid' (déjà payé, rien n'est pris),
-- 'busy' (le même travail est en cours), 'empty' (plus de réponse).
create or replace function public.cosme_check_reserve_credit(
  p_user uuid, p_feature text, p_ref text default null, p_ttl_sec integer default 180
) returns jsonb
language plpgsql security definer set search_path to 'cosme_check', 'public' as $$
declare v_status text; v_take jsonb; v_id uuid;
begin
  perform cosme_check.credit_lock(p_user);
  perform cosme_check.credit_sweep(p_user);
  if p_ref is not null then
    select status into v_status from cosme_check.credit_reservations
      where user_id = p_user and feature = p_feature and ref = p_ref and status in ('reserved', 'settled');
    if v_status = 'settled' then return jsonb_build_object('state', 'paid'); end if;
    if v_status = 'reserved' then return jsonb_build_object('state', 'busy'); end if;
  end if;
  v_take := cosme_check.credit_take(p_user, 1);
  if not (v_take->'state'->>'ok')::boolean then
    return (v_take->'state') || jsonb_build_object('state', 'empty');
  end if;
  insert into cosme_check.credit_reservations (user_id, feature, ref, day, from_period, from_grants, expires_at)
    values (p_user, p_feature, p_ref, current_date, (v_take->>'from_period')::int, v_take->'from_grants',
      now() + make_interval(secs => least(600, greatest(1, coalesce(p_ttl_sec, 180)))))
    returning id into v_id;
  return (v_take->'state') || jsonb_build_object('state', 'reserved', 'id', v_id);
end;
$$;

-- La réponse est arrivée : elle est payée. Si l'appel a duré plus que l'heure limite et que
-- la réponse avait été rendue entre-temps, elle est reprise (sans jamais bloquer personne).
create or replace function public.cosme_check_settle_credit(p_id uuid) returns boolean
language plpgsql security definer set search_path to 'cosme_check', 'public' as $$
declare r cosme_check.credit_reservations; v_take jsonb;
begin
  select * into r from cosme_check.credit_reservations where id = p_id;
  if not found then return false; end if;
  perform cosme_check.credit_lock(r.user_id);
  select * into r from cosme_check.credit_reservations where id = p_id for update;
  if r.status = 'settled' then return true; end if;
  if r.status = 'reserved' then
    update cosme_check.credit_reservations set status = 'settled', closed_at = now() where id = p_id;
    return true;
  end if;
  -- Rendue pour échec, ou un nouvel essai a déjà pris la suite : c'est lui qui paie.
  if r.reason is distinct from 'coupure' or (r.ref is not null and exists (
    select 1 from cosme_check.credit_reservations o where o.user_id = r.user_id and o.feature = r.feature
      and o.ref = r.ref and o.status in ('reserved', 'settled'))) then return false; end if;
  v_take := cosme_check.credit_take(r.user_id, 1);
  update cosme_check.credit_reservations set status = 'settled', reason = null, closed_at = now(), day = current_date,
    from_period = coalesce((v_take->>'from_period')::int, 0), from_grants = coalesce(v_take->'from_grants', '[]'::jsonb)
    where id = p_id;
  return true;
end;
$$;

create or replace function public.cosme_check_release_credit(p_id uuid) returns boolean
language plpgsql security definer set search_path to 'cosme_check', 'public' as $$
declare v_user uuid;
begin
  select user_id into v_user from cosme_check.credit_reservations where id = p_id;
  if v_user is null then return false; end if;
  perform cosme_check.credit_lock(v_user);
  return cosme_check.credit_give_back(p_id, 'echec');
end;
$$;

-- Les deux fonctions que les applis appellent : même contrat, plus le retour des appels coupés.
create or replace function public.cosme_check_consume_credit(p_feature text default null, p_count integer default 1)
returns jsonb
language plpgsql security definer set search_path to 'cosme_check', 'public' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then return jsonb_build_object('ok', false, 'error', 'unauthenticated'); end if;
  if p_count is null or p_count < 1 then p_count := 1; end if;
  if p_count > 10 then p_count := 10; end if; -- garde-fou
  perform cosme_check.credit_sweep(v_user);
  return cosme_check.credit_take(v_user, p_count)->'state';
end;
$$;

create or replace function public.cosme_check_get_credits() returns jsonb
language plpgsql security definer set search_path to 'cosme_check', 'public' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then return jsonb_build_object('ok', false, 'error', 'unauthenticated'); end if;
  perform cosme_check.credit_sweep(v_user);
  return cosme_check.credit_state(v_user);
end;
$$;

-- Réserver, garder et rendre : le serveur seulement. Une personne qui pourrait rendre
-- elle-même une réponse après l'avoir lue aurait tout gratuit.
revoke all on function
  cosme_check.credit_lock(uuid), cosme_check.credit_take(uuid, integer), cosme_check.credit_give_back(uuid, text),
  cosme_check.credit_sweep(uuid), public.cosme_check_reserve_credit(uuid, text, text, integer),
  public.cosme_check_settle_credit(uuid), public.cosme_check_release_credit(uuid)
  from public, anon, authenticated;
grant execute on function
  public.cosme_check_reserve_credit(uuid, text, text, integer),
  public.cosme_check_settle_credit(uuid), public.cosme_check_release_credit(uuid)
  to service_role;

notify pgrst, 'reload schema';
commit;
