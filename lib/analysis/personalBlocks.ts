/**
 * Ce qu'une vérification « pour toi » laisse dans une analyse : le score et les trois
 * blocs de « Ce qu'il faut retenir ». Miroir de ce que renvoie l'Edge Function
 * `personal-insights` (`supabase/functions/personal-insights/lib.ts`).
 */
type Tone = 'vert' | 'ambre' | 'rouge' | 'neutre'
export type PersonalBlock = { title: string; description: string; tone: Tone }
export type PersonalBlocks = { goals: PersonalBlock; skin: PersonalBlock; watch: PersonalBlock }

export type CompatTone = 'rouge' | 'orange' | 'jaune' | 'vert'
export type CompatLine = { label: string; points: number }
export type CompatBreakdown = { base: number; lines: CompatLine[] }
export type Compatibility = {
  score: number
  label: string
  tone: CompatTone
  subtitle: string
  relevance: 'personal' | 'product_only'
  /** Détail affichable du calcul (absent sur d'anciens scores persistés). */
  breakdown?: CompatBreakdown
}

// Version de prompt courante des blocs perso. DOIT rester synchro avec
// `PERSONAL_PROMPT_VERSION` de supabase/functions/personal-insights/lib.ts.
// Sert à détecter des blocs persistés PÉRIMÉS (générés sous un ancien prompt)
// et à déclencher un rafraîchissement silencieux (gratuit, déjà payé).
// v12 (juil 2026) : + score de compatibilité + objectifs transmis à l'IA.
// v21 : bonus tout actif utile (vert OU jaune), plus de malus « jaune sans lien ».
// v22 : fix affichage « Plafond : 0 orange » (clamp 100% n'est pas un plafond).
// v23 : fix score — plafond 100 AVANT restrictions (100% + restriction = 92).
// v24 : détection profil->risque musclée (against 7 + balayage), plancher retiré.
// v25 : filets déterministes étendus (allergènes/comédogènes/sulfates) + anti-contradiction.
// v26 : tout produit personnalisé si profil rempli (product_only = profil vide).
// v27 : sensibilités probables (inférence) comme indices against.
// v28 : fix anti-double-comptage insensible aux accents (silicone -5 ET -8).
// v29 : produit hors profil → score = qualité, lignes IA informatives (0 pt).
// v30 : sensibilités déduites du profil = -8 (comme une restriction cochée).
// v31 : produit hors profil → le positif est porté par les 3 blocs IA (goals
// nomme les vrais atouts d'une bonne formule), plus de liste d'actifs dans le calcul.
// v32, v33, v34 : côté serveur (`PERSONAL_PROMPT_VERSION`). Un essai compare les deux nombres :
// s'ils diffèrent, chaque ouverture d'une fiche vérifiée rappelle le serveur pour rien.
export const PERSONAL_BLOCKS_VERSION = 34

/** Une vérification déjà payée : la relire ne coûte rien. */
export interface SavedCheck {
  blocks: PersonalBlocks
  compatibility: Compatibility
  /** Faux : écrite par une ancienne version, à rafraîchir en silence (gratuit). */
  fresh: boolean
}

interface Kept {
  personalBlocks?: PersonalBlocks | null
  personalBlocksKey?: string | null
  compatibility?: Compatibility | null
}

/** Ce que garde `analyses.result_json`. Pur. */
export function readSavedCheck(result: unknown): SavedCheck | null {
  const r = (result ?? {}) as Kept
  if (!r.personalBlocks || !r.compatibility) return null
  return {
    blocks: r.personalBlocks,
    compatibility: r.compatibility,
    fresh: Boolean(r.personalBlocksKey?.startsWith(`v${PERSONAL_BLOCKS_VERSION}:`)),
  }
}

/** Vérifiée avant que le score existe : le serveur la refait sans rien prendre. */
export const isPaidFor = (result: unknown): boolean => Boolean(((result ?? {}) as Kept).personalBlocks)

/** La même analyse, avec sa vérification dedans. Pur. */
export function withCheck(result: unknown, check: { blocks: PersonalBlocks; compatibility: Compatibility | null }): Kept {
  return {
    ...((result ?? {}) as Kept),
    personalBlocks: check.blocks,
    compatibility: check.compatibility,
    personalBlocksKey: `v${PERSONAL_BLOCKS_VERSION}:local`,
  }
}
