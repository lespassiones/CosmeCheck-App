/**
 * Journées de l'historique : un instant devient un numéro de jour LOCAL, puis un
 * nom (« Aujourd'hui », « Hier », « Samedi 27 décembre »).
 *
 * Le décalage horaire est une FONCTION de l'instant, pas un nombre : en France il
 * change deux fois par an, et un scan de juillet rangé avec le décalage de
 * décembre tomberait parfois la veille. Pas d'`Intl` : ses textes varient d'un
 * moteur à l'autre, et une journée ne doit jamais changer de nom selon l'appareil.
 */

/** Minutes à ajouter à l'heure universelle pour obtenir l'heure locale à cet instant. */
export type OffsetAt = (ms: number) => number

/** Fuseau de l'appareil. */
export const deviceOffsetAt: OffsetAt = (ms) => -new Date(ms).getTimezoneOffset()

const DAY_MS = 24 * 60 * 60 * 1000

const WEEKDAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'] as const
const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
] as const

/** Numéro du jour local (0 = 1er janvier 1970). */
export function dayIndex(ms: number, offsetAt: OffsetAt): number {
  return Math.floor((ms + offsetAt(ms) * 60_000) / DAY_MS)
}

/** Nom d'une journée, vu d'aujourd'hui. L'année n'est écrite que si elle diffère. */
export function dayLabel(day: number, today: number): string {
  if (day >= today) return "Aujourd'hui"
  if (day === today - 1) return 'Hier'
  const date = new Date(day * DAY_MS)
  const dayOfMonth = date.getUTCDate()
  const label = `${WEEKDAYS[date.getUTCDay()]} ${dayOfMonth === 1 ? '1er' : dayOfMonth} ${MONTHS[date.getUTCMonth()]}`
  const year = date.getUTCFullYear()
  return year === new Date(today * DAY_MS).getUTCFullYear() ? label : `${label} ${year}`
}

/** Début de phrase « depuis cette journée » : « Depuis hier », « Depuis samedi 27 décembre ». */
export function sinceLabel(day: number, today: number): string {
  if (day >= today) return "Aujourd'hui"
  const label = dayLabel(day, today)
  return `Depuis ${label.charAt(0).toLowerCase()}${label.slice(1)}`
}
