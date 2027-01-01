/**
 * Demande au serveur si cette personne peut voir les remplaçants d'un produit
 * (`cosme_check_replacement_access`, qui n'en offre jamais deux, même avec deux
 * appels en même temps).
 */
import { readAccess, type ReplacementAccess } from '@/lib/offer/replacementAccess'
import { supabase } from '@/lib/supabase/client'

/** `claim` : elle ouvre son remplaçant offert sur ce produit. `null` : le serveur n'a pas répondu. */
export async function askAccess(ean: string, claim: boolean): Promise<ReplacementAccess | null> {
  try {
    const { data, error } = await supabase.rpc(
      'cosme_check_replacement_access' as never,
      { p_ean: ean, p_claim: claim } as never,
    )
    return error ? null : readAccess(data)
  } catch {
    return null
  }
}
