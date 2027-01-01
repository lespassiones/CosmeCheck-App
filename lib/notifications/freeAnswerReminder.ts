/**
 * « Je te préviens lundi » : une seule notification locale, le jour où sa réponse
 * gratuite revient. Programmée seulement si elle l'a demandé (feuille du bilan).
 *
 * Lundi à midi et quart, heure de chez elle : les réponses reviennent à minuit en
 * temps universel, donc toujours avant, de la Martinique à la Nouvelle-Calédonie.
 */
import { getNotificationsModule } from '@/lib/notifications/native'
import { nextMonday } from '@/lib/offer/rules'
import { REMIND } from '@/lib/offer/words'

/** Toujours le même : la redemander la remplace, il n'y en a jamais deux. */
const ID = 'reponse-gratuite'

export function reminderDate(now: Date): Date {
  const at = nextMonday(now)
  at.setMinutes(15)
  return at
}

/** `left` : produits qu'il lui reste à vérifier. Best-effort. */
export async function remindFreeAnswer(left: number, now = new Date()): Promise<boolean> {
  const Notifications = getNotificationsModule()
  if (!Notifications) return false
  const date = reminderDate(now)
  try {
    await Notifications.scheduleNotificationAsync({
      identifier: ID,
      content: { title: REMIND.push.title, body: REMIND.push.body(left), data: { url: '/(tabs)/scan?mode=barcode' } },
      trigger: Notifications.SchedulableTriggerInputTypes?.DATE
        ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date }
        : { date },
    })
    return true
  } catch {
    return false
  }
}
