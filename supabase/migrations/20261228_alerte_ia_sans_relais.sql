-- L'alerte « appels IA en echec » ne compte plus les reponses donnees par un secours.
-- Le 27/12/2026, 19 reponses reussies de Claude (status 'fallback') ont declenche un e-mail d'alerte :
-- la fonction comptait tout ce qui n'etait pas 'success'. Seules les demandes restees sans reponse
-- (status 'error') sont des echecs. Le nombre de secours est rendu a part (ai_relais_last_hour).
-- Rejouable sans risque.
CREATE OR REPLACE FUNCTION public.cosme_check_admin_health()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'cosme_check', 'public', 'cron'
AS $function$
DECLARE
  v_errors_1h int;
  v_ai_errors_1h int;
  v_ai_relais_1h int;
  v_cost_today numeric;
  v_cost_threshold numeric;
  v_crons jsonb;
  v_rc_last timestamptz;
BEGIN
  SELECT count(*) INTO v_errors_1h FROM cosme_check.error_log WHERE created_at > now() - interval '1 hour';
  -- « fallback » = un secours (Claude, Mistral) a repondu : la personne a eu son resultat, ce n'est pas un echec.
  SELECT count(*) FILTER (WHERE status IS DISTINCT FROM 'success' AND status IS DISTINCT FROM 'fallback'),
         count(*) FILTER (WHERE status = 'fallback')
    INTO v_ai_errors_1h, v_ai_relais_1h
  FROM cosme_check.ai_logs WHERE created_at > now() - interval '1 hour';
  -- Estimation grossiere du cout IA du jour (tarif gpt-4o-mini ; le reel OpenAI arrive a J+1).
  SELECT COALESCE(sum(COALESCE(tokens_in,0))*0.15/1e6 + sum(COALESCE(tokens_out,0))*0.6/1e6, 0)
    INTO v_cost_today FROM cosme_check.ai_logs WHERE created_at >= date_trunc('day', now());
  SELECT ai_cost_alert_daily_usd INTO v_cost_threshold FROM cosme_check.app_config WHERE id = 1;

  -- Derniere execution reussie de chaque cron + retard vs sa cadence attendue.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'jobname', j.jobname,
           'schedule', j.schedule,
           'active', j.active,
           'last_success', d.last_success,
           'last_status', d.last_status
         ) ORDER BY j.jobname), '[]'::jsonb)
    INTO v_crons
  FROM cron.job j
  LEFT JOIN LATERAL (
    SELECT max(end_time) FILTER (WHERE status = 'succeeded') AS last_success,
           (SELECT status FROM cron.job_run_details d2 WHERE d2.jobid = j.jobid ORDER BY start_time DESC LIMIT 1) AS last_status
    FROM cron.job_run_details d1 WHERE d1.jobid = j.jobid
  ) d ON true;

  RETURN jsonb_build_object(
    'errors_last_hour', v_errors_1h,
    'ai_errors_last_hour', v_ai_errors_1h,
    'ai_relais_last_hour', v_ai_relais_1h,
    'ai_cost_today_estimated_usd', round(v_cost_today, 4),
    'ai_cost_daily_threshold_usd', v_cost_threshold,
    'crons', v_crons,
    'checked_at', now()
  );
END;
$function$;
