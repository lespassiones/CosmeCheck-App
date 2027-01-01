/**
 * Une ligne de la table `analyses` devient une ligne de l'historique.
 *
 * Les analyses récentes arrivent avec leur `result_json` (la bande, la recherche par
 * ingrédient) ; les plus anciennes sans, parce qu'il est lourd. `band` et `counts`
 * valent alors `null` : la ligne garde ses étoiles, sans bande.
 */
import { normalizeToken } from '@/lib/analysis/alternativesFilter'
import { bandOf, type BandTone } from '@/lib/analysis/band'
import { applyColorCap, resolveDisplayScore } from '@/lib/analysis/scoreCap'
import { parseAnalyseResponse } from '@/lib/analysis/types'
import { categoryLabel, type ProductCategory } from '@/lib/categoryLabel'
import { decodeHtml } from '@/lib/decodeHtml'
import { canonicalCode, catalogForms } from '@/lib/history/codes'
import type { CatalogLightRow } from '@/lib/history/scanPages'
import type { DatedAnalysis } from '@/lib/history/timeline'

export interface AnalysisRow {
  id: string
  name: string | null
  product_label: string | null
  brand: string | null
  ean: string | null
  product_type: string | null
  score: number | null
  category: string | null
  favori: boolean | null
  created_at: string
  /** Absents des analyses anciennes, lues sans leur contenu. */
  input_text?: string | null
  result_json?: unknown
}

export interface ColorCounts {
  vert: number
  jaune: number
  orange: number
  rouge: number
}

/** Modèle de vue d'une analyse : la liste, le filtre, le menu et la promesse. */
export interface HistoryItem extends DatedAnalysis {
  title: string
  category: string | null
  /** `null` : analyse lue sans son contenu. */
  counts: ColorCounts | null
  /** Sa liste d'ingrédients en couleurs, dans l'ordre. `null` : pas lue. */
  band: BandTone[] | null
  latestCoherenceId: string | null
  brand: string | null
  imageUrl: string | null
  // Pour la feuille « Analyser la promesse ».
  productLabel: string | null
  productType: string | null
  /** Composition. `null` : pas lue, à demander au moment d'analyser la promesse. */
  inciText: string | null
}

/** Première fiche du catalogue, dans l'ordre des écritures du code, qui convient. */
function findCatalogRow(
  raw: string | null,
  rows: ReadonlyMap<string, CatalogLightRow>,
  suits: (row: CatalogLightRow) => boolean,
): CatalogLightRow | null {
  if (!raw) return null
  for (const form of catalogForms(raw)) {
    const row = rows.get(form)
    if (row && suits(row)) return row
  }
  return null
}

export function buildAnalysisItem(
  row: AnalysisRow,
  latestCoherenceId: string | null,
  catalog: ReadonlyMap<string, CatalogLightRow>,
): HistoryItem {
  const parsed = parseAnalyseResponse(row.result_json)
  const title = decodeHtml(row.name?.trim() || row.product_label?.trim()) || 'Analyse'
  const brand = decodeHtml(row.brand?.trim()) || null

  // Même note que sur la fiche : celle du catalogue d'abord, avec SES compteurs
  // pour le plafond couleur ; sinon celle de l'analyse, avec les siens.
  const noted = findCatalogRow(row.ean, catalog, (r) => r.score !== null)
  const score = resolveDisplayScore(noted?.score, parsed?.score ?? row.score)
  const orange = noted ? noted.count_orange : parsed?.counts.orange
  const rouge = noted ? noted.count_rouge : parsed?.counts.rouge

  // Recherche : nom, marque et nom, libellé, et chaque ingrédient.
  const tokens = new Set<string>()
  const addToken = (raw: string | null | undefined) => {
    const token = normalizeToken(raw ?? '')
    if (token) tokens.add(token)
  }
  addToken(`${brand ?? ''} ${title}`)
  addToken(decodeHtml(row.product_label))
  for (const it of parsed?.items ?? []) {
    addToken(it.name)
    addToken(it.input)
  }

  return {
    id: row.id,
    code: canonicalCode(row.ean),
    at: Date.parse(row.created_at),
    score: score === null ? null : applyColorCap(score, orange ?? 0, rouge ?? 0),
    searchTokens: [...tokens],
    favori: row.favori ?? false,
    title,
    category:
      categoryLabel((parsed?.category ?? row.category) as ProductCategory | null) ??
      parsed?.productType ??
      null,
    counts: parsed
      ? {
          vert: parsed.counts.vert ?? 0,
          jaune: parsed.counts.jaune ?? 0,
          orange: parsed.counts.orange ?? 0,
          rouge: parsed.counts.rouge ?? 0,
        }
      : null,
    band: bandOf(parsed?.items),
    latestCoherenceId,
    brand,
    imageUrl: findCatalogRow(row.ean, catalog, (r) => Boolean(r.image_url))?.image_url ?? null,
    productLabel: decodeHtml(row.product_label?.trim() || row.name?.trim()) || null,
    productType: row.product_type ?? parsed?.productType ?? null,
    inciText: row.input_text === undefined ? null : (row.input_text ?? ''),
  }
}
