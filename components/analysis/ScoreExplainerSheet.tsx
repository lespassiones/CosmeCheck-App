/**
 * ScoreExplainerSheet : « Comment sa note est calculée ».
 *
 * Pendant Cosme Check de la page « Comment le produit est-il noté ? » d'INCI
 * Beauty, mais : (1) PERSONNALISÉ avec les données réelles du produit affiché
 * (sa note, sa bande, sa position face à la moyenne de sa catégorie),
 * (2) textes reformulés (pas de copier-coller), (3) logique pure, AUCUNE IA.
 *
 * Sections :
 *   1. Sa note (les mêmes étoiles que sur sa fiche).
 *   2. Face aux produits similaires (moyenne de la sous-catégorie + écart).
 *   3. Ses ingrédients (sa bande) et ce que veulent dire les couleurs.
 *   4. Sur quoi repose la note (barème reformulé + plancher de sécurité).
 *   5. Les sources officielles.
 */
import { useMemo, type FC, type ReactNode } from 'react'
import {
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type DimensionValue,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'

import { Band } from '@/components/design/Band'
import { PaperGrain } from '@/components/design/PaperGrain'
import { QualityStars } from '@/components/onboarding/flow/product'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { SheetTop } from '@/components/shared/SheetParts'
import { colors } from '@/constants/colors'
import { cardEdge } from '@/constants/shadows'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { useCategoryScoreStats } from '@/hooks/useCategoryScoreStats'
import { bandOf } from '@/lib/analysis/band'
import { shadeCount, SHADES, traitColor, type Shade } from '@/lib/analysis/colorWords'
import { colorCounts } from '@/lib/analysis/composition'
import { scoreLabelFromScore } from '@/lib/analysis/scoreCap'
import type { AnalyseItem } from '@/lib/analysis/types'
import { verdictToneFromScore } from '@/lib/essentiel/engine'

/** Sources officielles citées dans la méthodologie (liens vers les vraies pages). */
const RESOURCES: { label: string; sub: string; url: string }[] = [
  {
    label: 'Règlement (CE) n° 1223/2009',
    sub: 'Cadre européen des cosmétiques + annexes (substances interdites, restreintes, colorants, conservateurs, filtres UV)',
    url: 'https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32009R1223',
  },
  {
    label: 'ANSES',
    sub: "Agence nationale de sécurité sanitaire de l'alimentation, de l'environnement et du travail",
    url: 'https://www.anses.fr',
  },
  {
    label: 'ANSM',
    sub: 'Agence nationale de sécurité du médicament et des produits de santé',
    url: 'https://ansm.sante.fr',
  },
  {
    label: 'Comité scientifique européen (SCCS)',
    sub: 'Sécurité des consommateurs, Commission européenne',
    url: 'https://health.ec.europa.eu/scientific-committees/scientific-committee-consumer-safety-sccs_en',
  },
  {
    label: 'ECHA',
    sub: 'Agence européenne des produits chimiques',
    url: 'https://echa.europa.eu/fr',
  },
]

interface Props {
  visible: boolean
  onClose: () => void
  productName: string | null
  category: string | null
  score: number | null
  items: AnalyseItem[]
}

const LEGEND: Record<Shade, { title: string; desc: string }> = {
  vert: { title: 'Vert : rien à signaler', desc: 'Aucun risque connu à ce jour.' },
  jaune: { title: 'Jaune : à surveiller', desc: 'Encadré, parfois irritant ou allergène.' },
  orange: { title: 'Orange : synthèse ou pétrochimie', desc: 'Impact santé ou environnement à considérer.' },
  rouge: { title: 'Rouge : controversé', desc: 'Potentiellement à risque pour la santé ou la planète.' },
  unknown: { title: 'Gris : non reconnu', desc: "Ingrédient qu'on n'a pas pu évaluer." },
}

function pctLeft(score: number): DimensionValue {
  const pct = Math.max(4, Math.min(96, (score / 20) * 100))
  return `${pct}%` as DimensionValue
}

export const ScoreExplainerSheet: FC<Props> = ({
  visible,
  onClose,
  productName,
  category,
  score,
  items,
}) => {
  const stats = useCategoryScoreStats(category, visible)
  const band = useMemo(() => bandOf(items), [items])
  const counts = useMemo(() => colorCounts(items), [items])
  const avg = stats.data?.avgScore ?? null
  const delta = score != null && avg != null ? score - avg : null

  // Comparaison QUALITATIVE (pas de note chiffrée côté utilisateur : on parle étoiles).
  const compareSentence =
    delta == null
      ? null
      : delta > 0.5
        ? 'Ce produit est mieux noté que la moyenne des produits similaires.'
        : delta < -0.5
          ? 'Ce produit est moins bien noté que la moyenne des produits similaires.'
          : 'Ce produit est dans la moyenne des produits similaires.'

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <PaperGrain />
        <SheetTop title="Comment sa note est calculée" onClose={onClose} />

        <ScrollView contentContainerStyle={styles.content}>
          {/* 1. Sa note */}
          <Section title="Sa note">
            {score !== null ? (
              <QualityStars
                size={28}
                quality={{ starTone: verdictToneFromScore(score), scoreLabel: scoreLabelFromScore(score) }}
              />
            ) : null}
            <Text style={styles.paragraph}>
              De 1 étoile rouge (à éviter) à 5 étoiles vertes (très bien). Plus il y en a, plus ses
              ingrédients sont jugés sûrs.
            </Text>
          </Section>

          {/* 2. Face aux produits similaires */}
          {avg != null && score != null ? (
            <Section title="Face aux produits similaires">
              <Text style={styles.paragraph}>
                Comparé à la moyenne des produits de la même catégorie.
              </Text>
              <SimilarBar score={score} avg={avg} />
              <Text style={styles.compareNote}>
                <Text style={styles.bold}>{compareSentence}</Text>
                {stats.data?.productCount
                  ? ` Comparaison établie sur ${stats.data.productCount.toLocaleString('fr-FR')} produits de la même catégorie.`
                  : ''}
              </Text>
            </Section>
          ) : null}

          {/* 3. Sa bande, et ce que disent les couleurs */}
          <Section title="Ce que veulent dire les couleurs">
            {band ? (
              <>
                <Text style={styles.paragraph}>
                  Sa bande : un trait par ingrédient, dans l'ordre de l'étiquette. Le premier, c'est
                  ce qu'il y a le plus.
                </Text>
                <Band band={band} height={18} style={styles.band} />
              </>
            ) : null}
            <View style={styles.legend}>
              {SHADES.map((shade) => (
                <View key={shade} style={styles.legendRow}>
                  <View style={[styles.trait, { backgroundColor: traitColor(shade) }]} />
                  <View style={styles.legendText}>
                    <Text style={styles.legendTitle}>{LEGEND[shade].title}</Text>
                    <Text style={styles.legendDesc}>{LEGEND[shade].desc}</Text>
                  </View>
                  {counts[shade] > 0 ? (
                    <Text style={styles.legendCount} accessibilityLabel={`${counts[shade]} ${shadeCount(shade, counts[shade])}`}>
                      {counts[shade]}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          </Section>

          {/* 4. Sur quoi repose la note (méthodologie, sans dévoiler le barème) */}
          <Section title="Sur quoi repose la note">
            <Text style={styles.paragraph}>
              La note part des ingrédients écrits dans la liste. Les
              premiers comptent plus : c'est ce qu'il y a le plus dedans.
            </Text>
            <Text style={styles.paragraph}>
              Chaque ingrédient est apprécié au regard de la réglementation
              européenne des cosmétiques (Règlement CE 1223/2009) et des travaux
              d'organismes de référence comme l'ANSES, l'ANSM, le Comité
              scientifique européen pour la sécurité des consommateurs (SCCS) ou
              l'Agence européenne des produits chimiques (ECHA).
            </Text>
            <Text style={styles.paragraph}>
              Plus un ingrédient est encadré, discuté ou signalé comme préoccupant
              par ces sources, plus il pèse sur la note. Une composition faite
              d'ingrédients bien tolérés s'en sort donc mieux.
            </Text>
            <Text style={styles.footnote}>
              Pour les produits déjà référencés, la note provient d'une base
              d'évaluation spécialisée. Pour les produits trouvés hors base, elle
              est estimée à partir de leur composition. Une note basse ne veut pas
              dire « mauvais produit » : elle signale surtout la présence
              d'ingrédients qui font débat.
            </Text>
          </Section>

          {/* 5. Sources officielles (liens externes vers les vraies pages) */}
          <Section title="Sources officielles">
            <Text style={styles.paragraph}>
              Pour aller plus loin, consulte directement les textes et organismes
              de référence :
            </Text>
            <View style={styles.resources}>
              {RESOURCES.map((r, i) => (
                <ResourceRow key={r.url} {...r} showDivider={i < RESOURCES.length - 1} />
              ))}
            </View>
          </Section>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  )
}

// ── Sous-composants ──────────────────────────────────────────────────────────

const Section: FC<{ title: string; children: ReactNode }> = ({ title, children }) => (
  <View style={styles.section}>
    <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
    {children}
  </View>
)

/** Barre 0-20 à 5 segments + repères moyenne (tick) et produit (point). */
const SimilarBar: FC<{ score: number; avg: number }> = ({ score, avg }) => {
  const SEGMENTS = [
    colors.rating.rouge.DEFAULT,
    colors.rating.orange.DEFAULT,
    colors.rating.jaune.DEFAULT,
    // Les 2 tranches vertes (≥13, ≥17) : même vert unique, comme les pastilles.
    colors.rating.vert.DEFAULT,
    colors.rating.vert.DEFAULT,
  ]
  return (
    <View style={styles.gauge}>
      <View style={styles.gaugeTrack}>
        {SEGMENTS.map((c, i) => (
          <View key={i} style={[styles.gaugeSeg, { backgroundColor: c }]} />
        ))}
        {/* repère moyenne */}
        <View style={[styles.gaugeAvg, { left: pctLeft(avg) }]} />
        {/* repère produit */}
        <View style={[styles.gaugeDot, { left: pctLeft(score) }]} />
      </View>
      <View style={styles.gaugeScale}>
        <Text style={styles.gaugeScaleText}>Faible</Text>
        <Text style={styles.gaugeScaleText}>Très bien</Text>
      </View>
      <View style={styles.gaugeLegend}>
        <View style={styles.gaugeLegendItem}>
          <View style={styles.gaugeLegendDot} />
          <Text style={styles.gaugeLegendText}>Ce produit</Text>
        </View>
        <View style={styles.gaugeLegendItem}>
          <View style={styles.gaugeLegendTick} />
          <Text style={styles.gaugeLegendText}>Moyenne de la catégorie</Text>
        </View>
      </View>
    </View>
  )
}

/** Ligne « source officielle » : ouvre l'URL réelle dans le navigateur. */
const ResourceRow: FC<{
  label: string
  sub: string
  url: string
  showDivider: boolean
}> = ({ label, sub, url, showDivider }) => (
  <Pressable
    onPress={() => void Linking.openURL(url)}
    style={({ pressed }) => [
      styles.resourceRow,
      showDivider && styles.resourceDivider,
      pressed && { opacity: 0.55 },
    ]}
    accessibilityRole="link"
    accessibilityLabel={`Ouvrir ${label}`}
  >
    <View style={styles.resourceText}>
      <Text style={styles.resourceLabel}>{label}</Text>
      <Text style={styles.resourceSub}>{sub}</Text>
    </View>
    <Ionicons name="open-outline" size={18} color={colors.inkMuted} />
  </Pressable>
)

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.base, paddingBottom: spacing.xl, gap: spacing.base },
  section: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.md,
    ...cardEdge,
  },
  sectionTitle: { ...typography.cardTitle, color: colors.ink },
  paragraph: { ...typography.small, color: colors.inkMuted },
  bold: { fontFamily: fontFamilies.semiBold, color: colors.ink },
  compareNote: { ...typography.small, color: colors.inkMuted },
  // Gauge
  gauge: { marginVertical: spacing.xs },
  gaugeTrack: {
    flexDirection: 'row',
    height: 10,
    borderRadius: 5,
    overflow: 'visible',
    position: 'relative',
  },
  gaugeSeg: { flex: 1, height: 10 },
  gaugeAvg: {
    position: 'absolute',
    top: -4,
    width: 2,
    height: 18,
    marginLeft: -1,
    backgroundColor: colors.ink,
    borderRadius: 1,
  },
  gaugeDot: {
    position: 'absolute',
    top: -3,
    width: 16,
    height: 16,
    marginLeft: -8,
    borderRadius: 8,
    backgroundColor: colors.surface,
    borderWidth: 3,
    borderColor: colors.ink,
  },
  gaugeScale: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm },
  gaugeScaleText: { ...typography.xs, color: colors.inkMuted },
  gaugeLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.base, marginTop: spacing.sm },
  gaugeLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  gaugeLegendDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.surface,
    borderWidth: 3,
    borderColor: colors.ink,
  },
  gaugeLegendTick: { width: 2, height: 14, backgroundColor: colors.ink, borderRadius: 1 },
  gaugeLegendText: { ...typography.xs, color: colors.ink },
  // Sa bande, et les couleurs
  band: { marginBottom: spacing.xs },
  legend: { gap: spacing.md },
  legendRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  trait: { width: 6, alignSelf: 'stretch', borderRadius: 1 },
  legendText: { flex: 1, minWidth: 0 },
  legendTitle: { ...typography.smallSemiBold, color: colors.ink },
  legendDesc: { ...typography.xs, color: colors.inkMuted },
  legendCount: { fontFamily: fontFamilies.bold, fontSize: 17, lineHeight: 22, color: colors.ink },
  footnote: { ...typography.xs, color: colors.inkMuted },
  // Sources
  resources: { marginTop: -spacing.xs },
  resourceRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  resourceDivider: { borderBottomWidth: 1, borderBottomColor: colors.borderMuted },
  resourceText: { flex: 1, minWidth: 0 },
  resourceLabel: { ...typography.smallMedium, color: colors.ink },
  resourceSub: { ...typography.xs, color: colors.inkMuted, marginTop: 2 },
})
