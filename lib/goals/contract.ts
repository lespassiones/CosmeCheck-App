/**
 * Ce que les écrans des objectifs reçoivent : tout est déjà calculé et écrit
 * (`OBJECTIFS.md`, partie 9). Types seulement : un écran ne compte rien et ne compose
 * aucune phrase.
 */
import type { AlternativeProduct } from '@/lib/analysis/alternativesFilter'
import type { Level } from '@/lib/goals/proof'
import type { Use } from '@/lib/goals/uses'
import type { SkinProfile } from '@/lib/skin/profile'

/** Une phrase et son morceau en couleur : `strong` est toujours dans `text`. */
export interface Said {
  text: string
  strong: string
}

/** Une ligne de la comparaison : un objectif. */
export interface GoalRow {
  key: string
  label: string
}

/** Ses coches, par `GoalRow.key`. Absent : rien de connu. */
export type Levels = Readonly<Record<string, Level>>

/** Un produit trouvé. */
export interface GoalTile {
  ean: string
  /** « Crème », « Sérum » : se lit même quand il est fermé. */
  kind: string
  /** Gratuit : photo à flouter, et `brand`, `name`, `product` valent `null`. */
  closed: boolean
  brand: string | null
  name: string | null
  imageUrl: string | null
  /** En %, jamais sous 70. */
  score: number
  /** Sur 20, pour `NoteStars`. */
  note: number | null
  levels: Levels
  /** Déjà dans sa routine. */
  owned: boolean
  /** Pour ouvrir sa fiche ou l'ajouter. */
  product: AlternativeProduct | null
}

/** « Le tien » : un produit de sa routine. */
export interface GoalMine {
  analysisId: string
  ean: string | null
  brand: string | null
  name: string
  /** Troisième argument de `useProductImage`. */
  fallbackImage: string | null
  /** Peut être sous 70. */
  score: number
  note: number | null
  levels: Levels
  /** Il contient ce qu'elle évite. */
  avoided: boolean
}

/** Le plus petit nombre de produits qui coche le plus. */
export interface GoalStart {
  title: string
  items: { tile: GoalTile; ticks: (GoalRow & { level: 1 | 2 })[] }[]
  /** Une phrase par ligne, trois au plus. */
  notes: string[]
}

export interface GoalGroupView {
  use: Use
  title: string
  /** « 6 produits » */
  count: string
  rows: GoalRow[]
  /** « Sans parfum ni alcool ». `null` : elle n'évite rien. */
  without: string | null
  mine: GoalMine | null
  picks: GoalTile[]
}

/** Il coche beaucoup, mais pas pour elle. Toujours en clair. */
export interface GoalFlagged {
  ean: string
  brand: string | null
  name: string
  imageUrl: string | null
  /** « Coche 3 de tes 4 objectifs » */
  said: string
  /** « Contient du parfum, que tu veux éviter » */
  why: string
  /** Seulement sous 70. Au-dessus, `null` : un bon % dirait le contraire de la raison. */
  score: number | null
  product: AlternativeProduct
}

/** Ce qu'elle veut. `ticked` : un des produits trouvés au moins le coche. */
export interface GoalWants {
  title: string
  items: (GoalRow & { ticked: boolean })[]
}

export interface GoalHonest {
  title: string
  lines: string[]
}

/** Ce que Premium ouvrirait, compté sur ce qui est fermé à l'écran. */
export interface GoalOffer {
  button: string
  count: number
  best: number
  /** Elle en voit déjà un en entier : ce qui est fermé, ce sont « les autres ». */
  others: boolean
}

export interface GoalScreenView {
  title: Said
  proof: string
  wants: GoalWants
  start: GoalStart
  groups: GoalGroupView[]
  flagged: { title: string; items: GoalFlagged[] } | null
  honest: GoalHonest | null
  /** `null` : tout est ouvert, rien à vendre. */
  offer: GoalOffer | null
  /** Tous les produits trouvés, pour la mesure. */
  count: number
}

export type GoalScreenState =
  | { kind: 'loading' }
  | { kind: 'noConsent' }
  | { kind: 'choose' }
  | { kind: 'searching' }
  | { kind: 'failed'; retry: () => void }
  | { kind: 'empty'; wants: GoalWants; honest: GoalHonest | null }
  | { kind: 'ready'; view: GoalScreenView }

export interface GoalScreen {
  state: GoalScreenState
  /** Ce que le choix montre déjà coché, ses « Autre » compris. */
  draft: SkinProfile
  /** Enregistre, et la recherche repart. Lève si l'enregistrement rate (le message est déjà affiché). */
  save: (draft: SkinProfile) => Promise<void>
}

/** La carte de l'accueil. */
export type GoalCardState =
  | { kind: 'none' }
  | { kind: 'waiting' }
  | {
      kind: 'choose' | 'found' | 'covered'
      title: Said
      sub: string
      /** Sous les photos : « 2 suffisent pour tout cocher. » `null` : rien de plus à dire. */
      hook: string | null
      button: string
      /** `found` : tous les produits, ceux par lesquels commencer d'abord. Vide sinon. */
      tiles: GoalTile[]
    }
