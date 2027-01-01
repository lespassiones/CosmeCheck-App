/**
 * Elle vient de dire oui à une notification : la question du téléphone, puis son choix
 * écrit dans le profil et sur l'appareil. Rend vrai si c'est accordé. Ne lève jamais.
 */
import { useCallback } from 'react'

import { useProfile } from '@/hooks/useProfile'
import { phCapture } from '@/lib/analytics/posthog'
import { markNotifPromptGranted } from '@/lib/notifications/optInPrompt'
import { loadNotifPromptState, saveNotifPromptState } from '@/lib/notifications/optInStorage'
import { readNotificationPrefs } from '@/lib/notifications/prefs'
import { registerPushToken } from '@/lib/notifications/pushToken'
import { requestPermission } from '@/lib/notifications/scheduler'

type Kept = { notifications?: Record<string, unknown> | null } | null | undefined

export function useEnableNotifications(where: 'credits' | 'app'): () => Promise<boolean> {
  const { profile, updateProfile } = useProfile()
  return useCallback(async () => {
    try {
      const granted = await requestPermission()
      phCapture('notification_permission', { granted, where })
      const prefs = readNotificationPrefs((profile?.preferences as Kept)?.notifications)
      await updateProfile({ notifications: { ...prefs, enabled: true, promptSeen: true } })
      if (granted) await registerPushToken()
      await saveNotifPromptState(markNotifPromptGranted(await loadNotifPromptState()))
      return granted
    } catch {
      return false
    }
  }, [profile?.preferences, updateProfile, where])
}
