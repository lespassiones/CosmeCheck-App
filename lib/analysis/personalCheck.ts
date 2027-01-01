/**
 * « Vérifier pour ma peau » : l'appel qui dépense une réponse de Perle sur une
 * fiche (Edge Function `personal-insights`, blocs et score). Relire un produit déjà
 * vérifié ne coûte rien.
 *
 * Un seul appel à la fois par analyse. Pourquoi (01/01/2027) : le produit du
 * parcours est vérifié en arrière-plan à l'inscription, et la personne peut ouvrir sa
 * fiche au même moment. Le serveur ne voit une analyse payée qu'une fois écrite : deux
 * appels en même temps prendraient deux réponses. Ici, le second attend le premier.
 */
import { withCheck, type Compatibility, type PersonalBlocks } from '@/lib/analysis/personalBlocks'
import { isNoCreditsRefusal } from '@/lib/credits/noCreditsCore'
import { cacheAnalysisRow, getCachedAnalysisRow } from '@/lib/storage/session'
import { supabase } from '@/lib/supabase/client'

export type PersonalCheck =
  | { status: 'ready'; blocks: PersonalBlocks; compatibility: Compatibility | null }
  /** Il manque sa peau ou ses cheveux dans le profil : rien n'a été dépensé. */
  | { status: 'profileIncomplete'; missingSection: 'skin' | 'hair' }
  /** Plus de réponse gratuite : rien n'a été dépensé. */
  | { status: 'locked' }
  | { status: 'error' }

interface Answer {
  blocks?: PersonalBlocks
  compatibility?: Compatibility | null
  profileIncomplete?: boolean
  missingSection?: 'skin' | 'hair'
}

/** L'analyse gardée sur l'appareil la porte aussi : la fiche rouverte s'affiche déjà vérifiée. */
async function remember(analysisId: string, check: { blocks: PersonalBlocks; compatibility: Compatibility | null }) {
  const row = await getCachedAnalysisRow(analysisId)
  if (!row) return
  await cacheAnalysisRow({ ...row, result_json: withCheck(row.result_json, check) as typeof row.result_json })
}

async function ask(analysisId: string): Promise<PersonalCheck> {
  try {
    const { data, error, response } = await supabase.functions.invoke('personal-insights', {
      body: { analysisId, compat: true },
    })
    if (error) {
      const res: Response | undefined = response ?? (error as { context?: Response }).context
      if (res?.status !== 429) return { status: 'error' }
      // Un 429 sans crédits est une limite de vitesse : une erreur simple.
      const body: unknown = await res.clone().json().catch(() => null)
      return { status: isNoCreditsRefusal(res.status, body) ? 'locked' : 'error' }
    }
    const r = data as Answer | null
    if (r?.profileIncomplete) return { status: 'profileIncomplete', missingSection: r.missingSection ?? 'skin' }
    return r?.blocks?.goals && r.blocks.skin && r.blocks.watch
      ? { status: 'ready', blocks: r.blocks, compatibility: r.compatibility ?? null }
      : { status: 'error' }
  } catch {
    return { status: 'error' }
  }
}

const running = new Map<string, Promise<PersonalCheck>>()

/** Une vérification de ce produit est déjà partie : la fiche l'attend au lieu d'en proposer une. */
export const isBeingChecked = (analysisId: string | null | undefined): boolean =>
  Boolean(analysisId) && running.has(analysisId as string)

/** Vérifie une analyse pour la personne connectée. Ne lève jamais. */
export function checkForMe(analysisId: string): Promise<PersonalCheck> {
  const known = running.get(analysisId)
  if (known) return known
  const work = ask(analysisId).finally(() => running.delete(analysisId))
  void work.then((c) => (c.status === 'ready' ? remember(analysisId, c) : undefined)).catch(() => {})
  running.set(analysisId, work)
  return work
}
