/**
 * Écrit un brouillon d'onboarding dans le profil de la personne connectée.
 *
 * Appelé dans deux cas :
 *   - `OnboardingDraftFlusher` (racine de l'app), dès qu'une session apparaît
 *     alors qu'un parcours invité est terminé ;
 *   - la fin du parcours en mode `member` (déjà connecté).
 *
 * ⚠️ Une lecture du profil est presque toujours EN VOL à cet instant (`useProfile`
 * vient de voir la session). Elle rapporte l'état d'avant : arrivée après nous,
 * elle effaçait `onboardingShown` du cache et le questionnaire recommençait
 * (12/12/2026, `onboardingFlushRace.test.ts`). D'où les `cancelQueries`.
 *
 * Le cache React Query du profil est mis à jour de façon OPTIMISTE et
 * SYNCHRONE avant l'écriture réseau : l'AuthGuard voit `onboardingShown` dans
 * le même tick et enchaîne vers le paywall sans renvoyer au questionnaire.
 */

import type { QueryClient } from '@tanstack/react-query'

import { db } from '@/lib/supabase/client'
import type { UserProfileRow } from '@/lib/supabase/types'
import { phCapture } from '@/lib/analytics/posthog'
import { registerPushToken } from '@/lib/notifications/pushToken'
import { buildOnboardingPreferences } from '@/lib/onboarding/buildPreferences'
import { clearDraft, type OnboardingDraft } from '@/lib/onboarding/draft'
import { flushFirstProduct, queueFirstProduct } from '@/lib/onboarding/firstProduct'

function asPrefs(p: unknown): Record<string, unknown> {
  return p && typeof p === 'object' && !Array.isArray(p) ? (p as Record<string, unknown>) : {}
}

async function readProfile(userId: string): Promise<UserProfileRow | null> {
  const { data, error } = await db()
    .from('user_profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle()
  // Lecture ratée ≠ profil vide : continuer écraserait TOUTES les préférences
  // d'un compte existant (restrictions, notifications…) par le seul brouillon.
  if (error) throw error
  return (data as UserProfileRow | null) ?? null
}

export async function applyOnboardingDraft(params: {
  userId: string
  draft: OnboardingDraft
  queryClient: QueryClient
}): Promise<void> {
  const { userId, draft, queryClient } = params
  const row = await readProfile(userId)
  const next = buildOnboardingPreferences(
    asPrefs(row?.preferences),
    draft,
    new Date().toISOString(),
  )
  const firstName = draft.firstName?.trim() || null
  const nextPreferences = next as UserProfileRow['preferences']

  await queryClient.cancelQueries({ queryKey: ['profile', userId] })
  const previous = queryClient.getQueryData<UserProfileRow | null>(['profile', userId])
  queryClient.setQueryData<UserProfileRow | null>(['profile', userId], (old) =>
    old || row
      ? ({ ...row, ...old, preferences: nextPreferences, first_name: firstName ?? old?.first_name ?? row?.first_name ?? null } as UserProfileRow)
      : ({ id: userId, preferences: nextPreferences, first_name: firstName } as UserProfileRow),
  )

  const payload: Record<string, unknown> = { id: userId, preferences: next }
  if (firstName) payload.first_name = firstName
  const { data: saved, error } = await db()
    .from('user_profiles')
    .upsert(payload as never)
    .select('*')
    .single()
  if (error) {
    // Écriture ratée : on retire l'optimisme. Sinon le cache disait « parcours
    // fait » et le serveur non, et la relecture suivante du profil renvoyait la
    // personne au questionnaire en pleine session. Le parcours connecté
    // reprendra depuis ce même brouillon.
    if (previous !== undefined) queryClient.setQueryData(['profile', userId], previous)
    else void queryClient.invalidateQueries({ queryKey: ['profile', userId] })
    throw error
  }

  // Une relecture partie PENDANT l'écriture ne compte pas : la ligne enregistrée
  // fait foi, et elle est en cache avant que le brouillon ne s'efface.
  await queryClient.cancelQueries({ queryKey: ['profile', userId] })
  if (saved) queryClient.setQueryData<UserProfileRow | null>(['profile', userId], saved as UserProfileRow)

  // Effets de bord best-effort : aucun ne doit faire échouer la fin du parcours.
  if (draft.notifications === 'granted') void registerPushToken().catch(() => {})
  if (draft.consent?.granted) {
    phCapture('data_consent_granted', { version: draft.consent.version, flow: 'perle' })
  }
  phCapture('onboarding_completed', {
    flow: 'perle',
    consent: draft.consent?.granted === true,
    scanned: Boolean(draft.scanned),
  })

  // Noté sur l'appareil AVANT d'effacer le brouillon : rien ne se perd entre les deux.
  await queueFirstProduct(userId, draft)
  await clearDraft()
  void flushFirstProduct(userId, queryClient)
}
