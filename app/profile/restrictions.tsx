/**
 * « Mes restrictions » : ce qu'elle évite. Une question, deux façons d'y répondre.
 *
 *   - « Familles » : les familles d'ingrédients (cosme_check.ingredient_families), une
 *     coche par ligne. Les siennes d'abord, puis les plus connues, le reste derrière un
 *     bouton (01/01/2027) ; la recherche les voit toutes. « Autre », toujours en dernier,
 *     pour le dire avec ses mots.
 *   - « Ingrédients » : chercher un nom précis (cosme_check_search) et l'ajouter.
 *
 * Tout est persisté dans user_profiles.preferences.restrictions via un
 * read-modify-write non destructif des autres clés de preferences.
 */

import { type FC, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { useQueryClient } from '@tanstack/react-query'
import { Ionicons } from '@expo/vector-icons'

import { colors } from '@/constants/colors'
import { spacing, radius } from '@/constants/spacing'
import { cardEdge } from '@/constants/shadows'
import { typography } from '@/constants/typography'
import { db, supabase } from '@/lib/supabase/client'
import { readRestrictions, type UserProfileRow } from '@/lib/supabase/types'
import { useAuth } from '@/hooks/useAuth'
import { useProfile } from '@/hooks/useProfile'
import { PaperGrain } from '@/components/design/PaperGrain'
import { QuietButton } from '@/components/design/QuietButton'
import { InferredRestrictionsCard } from '@/components/profile/InferredRestrictionsCard'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { KeyboardScroll } from '@/components/shared/KeyboardScroll'
import { useOther } from '@/components/shared/OtherAnswer'
import { PageTop } from '@/components/shared/PageTop'
import { SearchBar } from '@/components/shared/SearchBar'
import { SegmentedControl } from '@/components/shared/SegmentedControl'

const MAX_FAMILIES = 60
const MAX_INGREDIENTS = 80
const SEARCH_DEBOUNCE_MS = 250
/** Les familles montrées d'emblée, en plus des siennes : les plus connues, dans l'ordre de la base. */
const FIRST_FAMILIES = 10
const AVOID_SAVE_MS = 800

type Tab = 'families' | 'ingredients'

interface IngredientFamily {
  slug: string
  tagSlug: string | null
  name: string
}

interface SearchResult {
  slug: string
  name: string
  colorRating: string | null
}

/** Builder PostgREST minimal pour la table `ingredient_families` (non typée). */
interface FamiliesQuery {
  select: (cols: string) => FamiliesQuery
  eq: (col: string, val: unknown) => FamiliesQuery
  order: (col: string, opts: { ascending: boolean }) => FamiliesQuery
  then: PromiseLike<{ data: unknown; error: unknown }>['then']
}

function asPrefsObject(prefs: UserProfileRow['preferences'] | undefined): Record<string, unknown> {
  if (prefs && typeof prefs === 'object' && !Array.isArray(prefs)) {
    return prefs as Record<string, unknown>
  }
  return {}
}

const RestrictionsScreen: FC = () => {
  const insets = useSafeAreaInsets()
  const { user } = useAuth()
  const userId = user?.id ?? null
  const { profile, skin, restrictions, updateProfile, saveSkin } = useProfile()
  const queryClient = useQueryClient()

  const [tab, setTab] = useState<Tab>('families')
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Catalogue des familles (chargé une fois).
  const [families, setFamilies] = useState<IngredientFamily[]>([])
  const [familiesLoading, setFamiliesLoading] = useState(true)

  // Recherche d'ingrédients.
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const familySet = useMemo(() => new Set(restrictions.families), [restrictions.families])
  // Filtre local de la liste des familles (aucune requête).
  const [familyQuery, setFamilyQuery] = useState('')
  const [allFamilies, setAllFamilies] = useState(false)

  // ── Chargement du catalogue de familles ───────────────────────────
  useEffect(() => {
    let active = true
    setFamiliesLoading(true)
    void (async () => {
      try {
        // `ingredient_families` n'est pas typée dans Database → cast explicite.
        const { data, error: famErr } = await (
          db().from('ingredient_families' as never) as unknown as FamiliesQuery
        )
          .select('slug, tag_slug, name, sort_order')
          .eq('active', true)
          .order('sort_order', { ascending: true })
          .order('name', { ascending: true })
        if (!active) return
        if (famErr || !data) {
          // Dégradation gracieuse : pas de catalogue → message dans l'onglet.
          setFamilies([])
        } else {
          setFamilies(
            (data as { slug: string; tag_slug: string | null; name: string }[]).map((r) => ({
              slug: r.slug,
              tagSlug: r.tag_slug,
              name: r.name,
            })),
          )
        }
      } catch {
        if (active) setFamilies([])
      } finally {
        if (active) setFamiliesLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [])

  // Familles actives (avec tag) d'abord, puis « bientôt actives ».
  const sortedFamilies = useMemo(() => {
    const withTag = families.filter((f) => f.tagSlug)
    const without = families.filter((f) => !f.tagSlug)
    return [...withTag, ...without]
  }, [families])

  // Familles cochées en tête, selon la sélection À L'OUVERTURE de l'écran : l'ordre
  // reste ensuite figé, sinon une ligne qu'on décoche sauterait sous le doigt.
  const [pinnedOn, setPinnedOn] = useState<Set<string> | null>(null)
  useEffect(() => {
    if (pinnedOn === null && families.length > 0) setPinnedOn(new Set(restrictions.families))
  }, [pinnedOn, families.length, restrictions.families])

  // Puis filtre du champ « Rechercher une famille » (insensible à la casse et aux accents).
  const visibleFamilies = useMemo(() => {
    const first = pinnedOn ?? new Set<string>()
    const on = sortedFamilies.filter((f) => first.has(f.slug))
    const off = sortedFamilies.filter((f) => !first.has(f.slug))
    const q = normalize(familyQuery.trim())
    if (q) return [...on, ...off].filter((f) => normalize(f.name).includes(q))
    return [...on, ...(allFamilies ? off : off.slice(0, FIRST_FAMILIES))]
  }, [sortedFamilies, pinnedOn, familyQuery, allFamilies])
  const hiddenFamilies = familyQuery.trim() ? 0 : families.length - visibleFamilies.length

  // ── Persistance read-modify-write ─────────────────────────────────
  const persist = useCallback(
    async (
      transform: (r: ReturnType<typeof readRestrictions>) => ReturnType<typeof readRestrictions>,
    ) => {
      if (!userId) return
      setIsSaving(true)
      setError(null)
      try {
        // Part du DERNIER état connu (cache, mis à jour de façon optimiste par
        // updateProfile), pas du profil de ce rendu : deux cases cochées à
        // quelques centaines de ms d'écart s'écrasaient l'une l'autre, et
        // l'interrupteur attendait l'écriture + la relecture pour bouger.
        const latest = queryClient.getQueryData<UserProfileRow | null>(['profile', userId])
        const prefs = asPrefsObject(latest?.preferences ?? profile?.preferences)
        const next = transform(readRestrictions(prefs))
        await updateProfile({ restrictions: next })
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Une erreur est survenue.')
      } finally {
        setIsSaving(false)
      }
    },
    [userId, profile?.preferences, queryClient, updateProfile],
  )

  const toggleFamily = useCallback(
    (slug: string) => {
      persist((r) => {
        if (r.families.includes(slug)) {
          return { ...r, families: r.families.filter((f) => f !== slug) }
        }
        if (r.families.length >= MAX_FAMILIES) return r
        return { ...r, families: [...r.families, slug] }
      })
    },
    [persist],
  )

  const addIngredient = useCallback(
    (res: SearchResult) => {
      setQuery('')
      setResults([])
      persist((r) => {
        if (r.ingredients.some((i) => i.slug === res.slug)) return r
        if (r.ingredients.length >= MAX_INGREDIENTS) return r
        return {
          ...r,
          ingredients: [...r.ingredients, { slug: res.slug, name: res.name }],
        }
      })
    },
    [persist],
  )

  const removeIngredient = useCallback(
    (slug: string) =>
      persist((r) => ({ ...r, ingredients: r.ingredients.filter((i) => i.slug !== slug) })),
    [persist],
  )

  // ── « Autre » : la même case que « Allergies connues » du profil ────
  const [avoid, setAvoid] = useState<string | null>(null)
  const pendingAvoid = useRef<{ text: string; timer: ReturnType<typeof setTimeout> } | null>(null)
  const saveAvoid = useRef<(text: string) => void>(() => {})
  saveAvoid.current = (text) => {
    pendingAvoid.current = null
    saveSkin({ allergiesFreeform: text }).catch((e) =>
      setError(e instanceof Error ? e.message : 'Une erreur est survenue.'),
    )
  }
  const onChangeAvoid = (text: string) => {
    setAvoid(text)
    if (pendingAvoid.current) clearTimeout(pendingAvoid.current.timer)
    pendingAvoid.current = { text, timer: setTimeout(() => saveAvoid.current(text), AVOID_SAVE_MS) }
  }
  // Retour avant la fin du délai : ce qui est écrit part quand même.
  useEffect(
    () => () => {
      if (!pendingAvoid.current) return
      clearTimeout(pendingAvoid.current.timer)
      saveAvoid.current(pendingAvoid.current.text)
    },
    [],
  )

  // ── Recherche débounce via RPC cosme_check_search ──────────────────
  const onChangeQuery = useCallback((value: string) => {
    setQuery(value)
    setError(null)
    if (searchTimer.current) clearTimeout(searchTimer.current)
    const trimmed = value.trim()
    if (trimmed.length < 2) {
      setResults([])
      setSearching(false)
      return
    }
    setSearching(true)
    searchTimer.current = setTimeout(async () => {
      try {
        const { data, error: rpcErr } = await supabase.rpc(
          // RPC non typée dans Database → cast explicite (cf. ProductSearchMode).
          'cosme_check_search' as never,
          { q: trimmed, result_limit: 10 } as never,
        )
        if (rpcErr) throw rpcErr
        const rows = (data as { slug: string; name: string; color_rating: string | null }[] | null) ?? []
        setResults(
          rows
            .filter((r) => r && typeof r.slug === 'string' && typeof r.name === 'string')
            .map((r) => ({ slug: r.slug, name: r.name, colorRating: r.color_rating ?? null })),
        )
      } catch {
        // Dégradation gracieuse : recherche indisponible.
        setResults([])
      } finally {
        setSearching(false)
      }
    }, SEARCH_DEBOUNCE_MS)
  }, [])

  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current)
    },
    [],
  )

  const filteredResults = useMemo(
    () => results.filter((r) => !restrictions.ingredients.some((i) => i.slug === r.slug)),
    [results, restrictions.ingredients],
  )

  return (
    <View style={styles.root}>
      <PaperGrain />
      <SafeAreaView style={styles.safe} edges={['top']}>
        <PageTop
          onBack={() => router.back()}
          title="Mes restrictions"
          subtitle="Coche ce que tu évites : je te préviens sur chaque produit qui en contient."
          right={isSaving ? <ActivityIndicator size="small" color={colors.inkMuted} /> : null}
        />

        <KeyboardScroll
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing['2xl'] }]}
          showsVerticalScrollIndicator={false}
        >
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <SegmentedControl<Tab>
            segments={[
              { key: 'families', label: counted('Familles', restrictions.families.length) },
              { key: 'ingredients', label: counted('Ingrédients', restrictions.ingredients.length) },
            ]}
            value={tab}
            onChange={setTab}
          />

          {tab === 'families' ? (
            <>
              <SearchBar value={familyQuery} onChangeText={setFamilyQuery} placeholder="Chercher une famille" />
              <FamiliesList
                families={visibleFamilies}
                searching={familyQuery.trim().length > 0}
                loading={familiesLoading}
                selected={familySet}
                onToggle={toggleFamily}
                disabled={isSaving}
                avoid={avoid ?? skin.allergiesFreeform ?? ''}
                onChangeAvoid={onChangeAvoid}
              />
              {hiddenFamilies > 0 && !familiesLoading ? (
                <QuietButton label={`Voir les ${hiddenFamilies} autres familles`} onPress={() => setAllFamilies(true)} />
              ) : null}
              {/* Ce que ses réponses laissent penser. Rien n'est activé ; absent si pas calculé. */}
              <InferredRestrictionsCard userId={userId} />
            </>
          ) : (
            <IngredientsPanel
              query={query}
              onChangeQuery={onChangeQuery}
              searching={searching}
              results={filteredResults}
              onAdd={addIngredient}
              ingredients={restrictions.ingredients}
              onRemove={removeIngredient}
              disabled={isSaving}
            />
          )}
        </KeyboardScroll>
      </SafeAreaView>
    </View>
  )
}

const counted = (label: string, n: number): string => (n > 0 ? `${label} (${n})` : label)

/** Minuscules sans accents, pour filtrer « Parabènes » avec « parabene ». */
function normalize(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

// ─── Les familles : une coche par ligne ────────────────────────────────

const FamiliesList: FC<{
  families: IngredientFamily[]
  searching: boolean
  loading: boolean
  selected: Set<string>
  onToggle: (slug: string) => void
  disabled: boolean
  /** Ce qu'elle évite, avec ses mots. */
  avoid: string
  onChangeAvoid: (text: string) => void
}> = ({ families, searching, loading, selected, onToggle, disabled, avoid, onChangeAvoid }) => {
  const other = useOther({ question: 'avoid', value: avoid, onChange: onChangeAvoid })
  if (loading) {
    return (
      <View style={[styles.card, styles.cardPadded]}>
        <ActivityIndicator size="small" color={colors.inkMuted} />
      </View>
    )
  }
  return (
    <>
      <View style={styles.card}>
        {families.length === 0 ? (
          <Text style={[styles.emptyText, styles.cardPadded]}>
            {searching
              ? 'Aucune famille ne porte ce nom. Écris-le dans « Autre ».'
              : 'La liste ne se charge pas. Réessaie dans un instant.'}
          </Text>
        ) : (
          families.map((fam, i) => (
            <CheckRow
              key={fam.slug}
              label={fam.name}
              note={fam.tagSlug ? undefined : 'Bientôt'}
              on={selected.has(fam.slug)}
              first={i === 0}
              disabled={disabled}
              onPress={() => onToggle(fam.slug)}
            />
          ))
        )}
        {/* Toujours le dernier choix, même quand la recherche ne trouve rien. */}
        <CheckRow label={other.label} on={other.open} onPress={other.toggle} />
      </View>
      {other.field}
    </>
  )
}

const CheckRow: FC<{
  label: string
  note?: string
  on: boolean
  first?: boolean
  disabled?: boolean
  onPress: () => void
}> = ({ label, note, on, first = false, disabled = false, onPress }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    haptic="selection"
    pressScale={false}
    style={[styles.row, !first && styles.rowLine]}
    accessibilityRole="checkbox"
    accessibilityState={{ checked: on, disabled }}
    accessibilityLabel={label}
  >
    <Text style={[styles.rowText, on && styles.rowTextOn]}>{label}</Text>
    {note ? <Text style={styles.soon}>{note}</Text> : null}
    <Ionicons
      name={on ? 'checkmark-circle' : 'ellipse-outline'}
      size={26}
      color={on ? colors.rose : colors.gray300}
    />
  </Pressable>
)

// ─── Un ingrédient précis : le chercher, l'ajouter, le retirer ─────────

const IngredientsPanel: FC<{
  query: string
  onChangeQuery: (v: string) => void
  searching: boolean
  results: SearchResult[]
  onAdd: (r: SearchResult) => void
  ingredients: { slug: string; name: string }[]
  onRemove: (slug: string) => void
  disabled: boolean
}> = ({ query, onChangeQuery, searching, results, onAdd, ingredients, onRemove, disabled }) => {
  const showResults = query.trim().length >= 2
  return (
    <>
      <SearchBar value={query} onChangeText={onChangeQuery} placeholder="Chercher un ingrédient" />

      {showResults ? (
        <View style={styles.card}>
          {searching ? (
            <View style={styles.cardPadded}>
              <ActivityIndicator size="small" color={colors.inkMuted} />
            </View>
          ) : results.length === 0 ? (
            <Text style={[styles.emptyText, styles.cardPadded]}>Aucun ingrédient ne porte ce nom.</Text>
          ) : (
            results.map((r, i) => (
              <Pressable
                key={r.slug}
                onPress={() => onAdd(r)}
                disabled={disabled}
                haptic="selection"
                pressScale={false}
                style={[styles.row, i > 0 && styles.rowLine]}
                accessibilityRole="button"
                accessibilityLabel={`Éviter ${r.name}`}
              >
                <ColorDot color={r.colorRating} />
                <Text style={styles.rowText} numberOfLines={2}>
                  {r.name}
                </Text>
                <Text style={styles.add}>Ajouter</Text>
              </Pressable>
            ))
          )}
        </View>
      ) : null}

      {ingredients.length === 0 ? (
        showResults ? null : (
          <Text style={[styles.emptyText, styles.hint]}>
            Un ingrédient ne te va pas ? Cherche son nom ici, je le surveille pour toi.
          </Text>
        )
      ) : (
        <View style={styles.card}>
          {ingredients.map((ing, i) => (
            <View key={ing.slug} style={[styles.row, i > 0 && styles.rowLine]}>
              <Text style={[styles.rowText, styles.rowTextOn]} numberOfLines={2}>
                {ing.name}
              </Text>
              <Pressable
                disabled={disabled}
                onPress={() => void onRemove(ing.slug)}
                haptic="warning"
                style={styles.remove}
                accessibilityRole="button"
                accessibilityLabel={`Ne plus éviter ${ing.name}`}
              >
                <Text style={styles.removeText}>Retirer</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </>
  )
}

const ColorDot: FC<{ color: string | null }> = ({ color }) => {
  const c =
    color === 'Vert'
      ? colors.rating.vert.DEFAULT
      : color === 'Jaune'
        ? colors.rating.jaune.DEFAULT
        : color === 'Orange'
          ? colors.rating.orange.DEFAULT
          : color === 'Rouge'
            ? colors.rating.rouge.DEFAULT
            : colors.gray300
  return <View style={[styles.dot, { backgroundColor: c }]} />
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1 },
  content: { paddingHorizontal: spacing.base, paddingTop: spacing.xs, gap: spacing.md },
  error: { ...typography.small, color: colors.error },

  card: { backgroundColor: colors.surface, borderRadius: radius.card, overflow: 'hidden', ...cardEdge },
  cardPadded: { padding: spacing.lg },
  emptyText: { ...typography.small, color: colors.inkMuted },
  hint: { textAlign: 'center', paddingHorizontal: spacing.xl, paddingVertical: spacing.lg },

  row: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
  },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.borderMuted },
  rowText: { ...typography.body, flex: 1, minWidth: 0, color: colors.ink },
  rowTextOn: { ...typography.bodySemiBold },
  soon: { ...typography.xs, color: colors.inkMuted },
  dot: { width: 10, height: 10, borderRadius: 5 },
  add: { ...typography.smallSemiBold, color: colors.roseDeep },
  remove: { minHeight: 44, justifyContent: 'center', paddingLeft: spacing.sm },
  removeText: { ...typography.smallMedium, color: colors.inkMuted },
})

export default RestrictionsScreen

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
