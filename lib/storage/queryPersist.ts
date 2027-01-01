/**
 * React Query — persistance AsyncStorage.
 *
 * Le `QueryClient` mémoire est perdu à chaque cold start : on persiste
 * sélectivement les caches stables (profil, routine, history, dashboard) et on
 * EXCLUT ce qui doit toujours repartir frais : crédits (changent à chaque
 * analyse) et résultats d'Edge Functions IA (gérés par leur propre cache TTL).
 *
 * La logique de filtrage est exposée séparément (`shouldPersistQueryKey`) pour
 * être testée en pur, sans monter AsyncStorage.
 */

import type { Query } from '@tanstack/react-query'

/** Première clé d'une queryKey, en string (les autres segments sont ignorés). */
function rootKey(queryKey: unknown): string | null {
  if (!Array.isArray(queryKey) || queryKey.length === 0) return null
  const k = queryKey[0]
  return typeof k === 'string' ? k : null
}

/**
 * Décide si une `queryKey` doit être persistée à travers les sessions.
 *
 * BLACKLIST :
 *  - 'profile'           — pilote la porte d'onboarding ; ne doit jamais être
 *                          servi périmé au cold start (sinon flash dashboard).
 *  - 'credits'           — solde quotidien, doit toujours repartir frais.
 *  - 'ingredient-explain', 'compare-insights', 'routine-suggest'
 *                          — réponses IA cachées séparément avec leur TTL.
 *  - 'catalog-search'      — résultats de recherche, transients (staleTime 60s).
 *                          Aucun intérêt à les garder 7 jours sur disque.
 *  - 'better', 'replacement-access'
 *                          : ses remplaçants et ce qui lui est ouvert. Un achat
 *                          ou une réponse changée doit se voir tout de suite.
 *  - 'alternatives', 'eanAnalysis', 'productByEan'
 *                          — pages de produits candidats et JSON d'analyses
 *                          complets, transients (staleTime 5-30 min). Persistés,
 *                          ils s'accumulent 7 jours et gonflent le blob
 *                          JSON.parse au cold start pour rien (même raison que
 *                          'catalog-search').
 *  - 'ingredientsAlpha', 'ingredientsSearch'
 *                          : annuaire des ingrédients (une entrée par lettre de
 *                          l'index, pages de 60 qui grossissent au scroll) et
 *                          recherche au fil de la frappe. La RPC répond vite,
 *                          les garder 7 jours gonflerait le blob pour rien.
 *  - 'appConfig'           — feature flags + mode maintenance ; doit toujours
 *                          repartir frais (ne jamais servir un flag/maintenance
 *                          périmé au cold start).
 *
 * Tout le reste est persisté (routine, dashboard, history, scan-history,
 * ingredient, dailyPicks, etc.).
 */
export function shouldPersistQueryKey(queryKey: unknown): boolean {
  const k = rootKey(queryKey)
  if (k == null) return false
  return !NON_PERSISTED_ROOT_KEYS.has(k)
}

/**
 * Clés racines JAMAIS persistées (voir la liste commentée ci-dessus). Exportées
 * pour le ménage mémoire (`lib/storage/queryJanitor`) : ces requêtes sont
 * transitoires, elles peuvent quitter la mémoire peu après leur dernier usage.
 */
export const NON_PERSISTED_ROOT_KEYS: ReadonlySet<string> = new Set<string>([
  // Le profil pilote la porte d'onboarding (AuthGuard). Le persister sur
  // disque risque de router sur un `onboardingShown` PÉRIMÉ au cold start
  // (flash dashboard → retour onboarding). On le recharge frais à chaque
  // lancement (1 requête, négligeable) plutôt que de servir un état stale.
  'profile',
  'credits',
  'ingredient-explain',
  'compare-insights',
  'routine-suggest',
  'catalog-search',
  'alternatives',
  'eanAnalysis',
  'productByEan',
  // Ce que le serveur a déduit de sa peau : donnée de santé, jamais gardée sur l'appareil.
  'inferred-sensitivities',
  // Remplaçants trouvés avec son profil, et ce qui lui est ouvert : à relire.
  'better',
  // Les mêmes, pour « Tes remplacements » (`hooks/useSwapList`).
  'swap-mine',
  'swap-found',
  'replacement-access',
  'ingredientsAlpha',
  'ingredientsSearch',
  'appConfig',
  // 50 analyses AVEC result_json (feuille « Ajouter à ma routine ») : ~1 Mo
  // réécrit à chaque persist, rechargé au cold start pour rien.
  'routine-eligible-analyses',
  // URLs signées de photos de visage : expirent (1h) ; ne jamais persister
  // sur disque, sinon vignettes cassées au cold start.
  'skinPhotoUrl',
])

/**
 * L'Historique est sans limite, le stockage de l'appareil non : tout tient dans une
 * seule ligne AsyncStorage (2 Mo au plus sur Android), réécrite à chaque changement
 * de cache. Au-delà de ces tailles (300 à 600 octets par ligne), la liste est
 * simplement relue au prochain lancement.
 */
const HISTORY_MAX_PERSISTED_ANALYSES = 500
/** Une recherche ou le tri par note déroule TOUS les paquets de scans. */
const SCAN_HISTORY_MAX_PERSISTED_PAGES = 3

function isTooHeavyToPersist(query: Query): boolean {
  const data = query.state.data
  switch (rootKey(query.queryKey)) {
    case 'history':
      return Array.isArray(data) && data.length > HISTORY_MAX_PERSISTED_ANALYSES
    case 'scan-history':
      return ((data as { pages?: unknown[] })?.pages?.length ?? 0) > SCAN_HISTORY_MAX_PERSISTED_PAGES
    default:
      return false
  }
}

/** Predicate `dehydrateOptions.shouldDehydrateQuery` attendue par react-query. */
export function shouldDehydrateQuery(query: Query): boolean {
  // Ne persiste que les requêtes complètes (sinon on rejoue des erreurs).
  if (query.state.status !== 'success') return false
  return shouldPersistQueryKey(query.queryKey) && !isTooHeavyToPersist(query)
}

/**
 * Bumper de version : modifier cette chaîne invalide TOUTE la cache persistée
 * (ex. quand un type change). Évite des erreurs de désérialisation en prod.
 */
// v2 : purge les blobs persistés avant l'ajout de 'alternatives'/'eanAnalysis'
// à la blacklist (ils pouvaient peser lourd au JSON.parse du cold start).
// v3 : les lignes de 'history' portent une date et une note calculée (rangement
// par jour, tri par note) ; les anciennes n'en ont pas.
export const QUERY_PERSIST_BUSTER = 'cosmecheck-rq-v3'

/** Clé AsyncStorage utilisée par le persister. */
export const QUERY_PERSIST_KEY = 'cosmecheck:react-query-cache'

/** TTL max d'une cache persistée (au-delà : on repart de zéro). */
export const QUERY_PERSIST_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000 // 7 jours
