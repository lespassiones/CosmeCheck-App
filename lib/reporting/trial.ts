/**
 * Nos essais ne parlent ni à Sentry ni à PostHog ; un vrai téléphone, toujours.
 *
 * Le 01/01/2027 à 3 h 48, une copie construite sur le PC, sans clé RevenueCat et
 * branchée à la base locale, a envoyé `PAYWALL_SDK_UNAVAILABLE` au projet de
 * production depuis l'émulateur. Une fausse alerte use l'attention qu'on doit
 * aux vraies.
 *
 * Dans le doute, c'est un vrai téléphone : `Device.isDevice` seul ne suffit pas.
 * Il prend un Honor 8X (JSN-L22, vu au Cameroun en novembre 2026) pour un
 * émulateur. Sur Android, un émulateur doit donc aussi en porter le nom. Sur
 * iPhone, le simulateur est connu dès la construction : aucun doute possible.
 */
const LOCAL_SERVER = /^https?:\/\/(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(?=[:/]|$)/i
const EMULATOR_NAME = /sdk_gphone|google_sdk|android sdk built for|emulator/i

export function isTrial(at: {
  dev: boolean
  os: string
  isDevice: boolean
  /** Modèle et produit annoncés par l'appareil. */
  names: readonly (string | null | undefined)[]
  /** Adresse du serveur avec lequel l'appli a été construite. */
  server: string
}): boolean {
  if (at.dev || LOCAL_SERVER.test(at.server)) return true
  if (at.isDevice) return false
  return at.os === 'ios' || at.names.some((name) => EMULATOR_NAME.test(name ?? ''))
}
