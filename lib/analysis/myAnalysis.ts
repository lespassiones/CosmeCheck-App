/**
 * Son analyse d'un produit, celle qui est vérifiée d'abord. « Voir mon score » la rouvre
 * au lieu d'en créer une autre : une nouvelle, sans score, prendrait une deuxième réponse
 * pour le même produit.
 */
import { db } from '@/lib/supabase/client'

interface Mine {
  id: string
  /** Signature de sa vérification. `null` : pas encore vérifié. */
  paid: string | null
}

/** Pur. Les plus récentes d'abord. */
export const pickMine = (rows: readonly Mine[]): string | null => (rows.find((r) => r.paid) ?? rows[0])?.id ?? null

/** `null` : aucune, ou réseau coupé. */
export async function myAnalysisOf(userId: string, ean: string): Promise<string | null> {
  const { data } = await db()
    .from('analyses')
    .select('id, paid:result_json->>personalBlocksKey')
    .eq('user_id', userId)
    .eq('ean', ean)
    .order('created_at', { ascending: false })
    .limit(10)
  return pickMine((data ?? []) as unknown as Mine[])
}
