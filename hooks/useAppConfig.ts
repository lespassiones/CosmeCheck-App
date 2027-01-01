/**
 * useAppConfig — configuration applicative globale (feature flags + maintenance)
 * pilotée depuis l'admin (page « Paramètres »), lue au runtime via la RPC
 * publique `public.cosme_check_get_app_config()`.
 *
 * Le résultat jsonb expose :
 *   { signups_open, flag_deep_search, flag_suggestions, flag_advisor,
 *     flag_public_share, maintenance_mode, maintenance_message }
 *
 * FAIL-OPEN : si la RPC échoue (réseau, DB), on renvoie les valeurs par défaut
 * (tout activé, maintenance OFF) → un incident transitoire ne doit jamais
 * couper une feature ni afficher un faux écran de maintenance.
 *
 * Polling 5 min pour propager un changement admin (maintenance, flags) sans
 * rebuild ni redéploiement.
 */

import { useMemo } from 'react'
import { queryOptions, useQuery } from '@tanstack/react-query'

import { supabase } from '@/lib/supabase/client'

export interface AppConfig {
  signups_open: boolean
  flag_deep_search: boolean
  flag_suggestions: boolean
  flag_advisor: boolean
  flag_public_share: boolean
  /**
   * Flags du chantier rétention (juillet 2026). DÉROGATION VOLONTAIRE au
   * fail-open : défaut FALSE côté client ET côté DB tant que les features ne
   * sont pas lancées, pour qu'un échec RPC ne fasse jamais apparaître une
   * feature encore en rodage. Passer le défaut client à true au lancement si
   * on veut retrouver le comportement fail-open des autres flags.
   */
  flag_routine_reorganize: boolean
  flag_conflicts: boolean
  flag_weekly_picks: boolean
  /** Notifications (pilotables depuis l'admin). */
  notif_reminders_enabled: boolean
  notif_bilan_weekday: number // ISO 1 (lundi) .. 7 (dimanche)
  notif_bilan_hour: number // 0..23
  notif_conflict_alerts: boolean
  /**
   * Offre « gratuit serré » (31/12/2026). `null` : le serveur ne connaît pas encore
   * ce réglage ; c'est `readOfferRules` qui dit quoi en faire.
   */
  /** Remplaçants ouverts par compte. -1 : tous, plus aucun verrou. */
  free_replacements: number | null
  /** Jours sans ouvrir l'appli avant que l'offre puisse se montrer au retour. */
  paywall_return_days: number | null
  /** Réponses offertes une seule fois, à l'arrivée. */
  free_welcome_credits: number | null
  maintenance_mode: boolean
  maintenance_message: string | null
}

export const DEFAULT_APP_CONFIG: AppConfig = {
  signups_open: true,
  flag_deep_search: true,
  flag_suggestions: true,
  flag_advisor: true,
  flag_public_share: true,
  flag_routine_reorganize: false,
  flag_conflicts: false,
  flag_weekly_picks: false,
  notif_reminders_enabled: true,
  notif_bilan_weekday: 7,
  notif_bilan_hour: 18,
  notif_conflict_alerts: true,
  free_replacements: null,
  paywall_return_days: null,
  free_welcome_credits: null,
  maintenance_mode: false,
  maintenance_message: null,
}

export function readAppConfig(raw: unknown): AppConfig {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const bool = (k: keyof AppConfig): boolean =>
    typeof o[k] === 'boolean' ? (o[k] as boolean) : (DEFAULT_APP_CONFIG[k] as boolean)
  const int = (k: keyof AppConfig, min: number, max: number): number => {
    const v = o[k]
    if (typeof v === 'number' && Number.isFinite(v)) return Math.min(max, Math.max(min, Math.round(v)))
    return DEFAULT_APP_CONFIG[k] as number
  }
  const known = (k: keyof AppConfig, min: number): number | null => {
    const v = o[k]
    return typeof v === 'number' && Number.isInteger(v) && v >= min ? v : null
  }
  return {
    signups_open: bool('signups_open'),
    flag_deep_search: bool('flag_deep_search'),
    flag_suggestions: bool('flag_suggestions'),
    flag_advisor: bool('flag_advisor'),
    flag_public_share: bool('flag_public_share'),
    flag_routine_reorganize: bool('flag_routine_reorganize'),
    flag_conflicts: bool('flag_conflicts'),
    flag_weekly_picks: bool('flag_weekly_picks'),
    notif_reminders_enabled: bool('notif_reminders_enabled'),
    notif_bilan_weekday: int('notif_bilan_weekday', 1, 7),
    notif_bilan_hour: int('notif_bilan_hour', 0, 23),
    notif_conflict_alerts: bool('notif_conflict_alerts'),
    free_replacements: known('free_replacements', -1),
    paywall_return_days: known('paywall_return_days', 1),
    free_welcome_credits: known('free_welcome_credits', 0),
    maintenance_mode: bool('maintenance_mode'),
    maintenance_message:
      typeof o.maintenance_message === 'string' ? o.maintenance_message : null,
  }
}

interface UseAppConfigReturn {
  config: AppConfig
  isLoading: boolean
  refresh: () => void
}

/**
 * Requête de la config (clé globale, la même pour tout le monde). SANS
 * `refetchInterval` : React Query le gère PAR OBSERVATEUR, et ce hook est lu à
 * 7 endroits (chacun relançait son minuteur de 5 min). Le relevé périodique est
 * fait une seule fois par `BackgroundPollers`.
 */
export const appConfigQueryOptions = queryOptions<AppConfig>({
  queryKey: ['appConfig'],
  staleTime: 30 * 1000,
  gcTime: 5 * 60 * 1000,
  queryFn: async () => {
    const { data: row, error } = await supabase.rpc('cosme_check_get_app_config')
    if (error) throw error
    return readAppConfig(row)
  },
})

/** Intervalle du relevé unique (maintenance, flags : changements admin rares). */
export const APP_CONFIG_POLL_MS = 5 * 60 * 1000

export function useAppConfig(): UseAppConfigReturn {
  const { data, isLoading, refetch } = useQuery(appConfigQueryOptions)

  const config = useMemo(() => data ?? DEFAULT_APP_CONFIG, [data])

  return { config, isLoading, refresh: () => void refetch() }
}
