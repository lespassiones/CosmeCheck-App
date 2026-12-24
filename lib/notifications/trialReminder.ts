/**
 * Rappel de fin d'essai gratuit : une notification locale deux jours avant le
 * premier prélèvement.
 *
 * Le paywall promet « On te rappelle que l'essai se termine » : cette promesse
 * n'est affichée QUE si les notifications sont autorisées, et c'est ce module
 * qui la tient. Best-effort : aucun échec ne remonte à l'achat.
 *
 * Deux jours et pas la veille : Apple prélève si l'on annule à moins de 24 h de
 * la fin (`trialReminderDays`, `lib/paywall/prices.ts`).
 */

import { getNotificationsModule } from '@/lib/notifications/native'
import { trialReminderDays } from '@/lib/paywall/prices'

/** Délai avant le rappel. `null` si l'essai est trop court pour prévenir à temps. */
export function trialReminderDelayMs(trialDays: number): number | null {
  const days = trialReminderDays(trialDays)
  return days === null ? null : days * 24 * 60 * 60 * 1000
}

export async function scheduleTrialReminder(trialDays: number, now = Date.now()): Promise<boolean> {
  const delay = trialReminderDelayMs(trialDays)
  if (delay === null) return false
  const Notifications = getNotificationsModule()
  if (!Notifications) return false
  try {
    const trigger = Notifications.SchedulableTriggerInputTypes?.DATE
      ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(now + delay) }
      : { date: new Date(now + delay) }
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Ton essai gratuit se termine dans 2 jours',
        body: "Tu veux continuer ? Rien à faire. Sinon, annule aujourd'hui dans les réglages de ton compte : tu ne paieras rien.",
        data: { url: '/offre' },
      },
      trigger,
    })
    return true
  } catch {
    return false
  }
}
