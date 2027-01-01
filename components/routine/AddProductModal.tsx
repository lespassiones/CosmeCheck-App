/**
 * « Ajouter à ma routine » : ses produits déjà vérifiés, un toucher pour chacun, et au
 * dessus de quoi en vérifier un nouveau (01/01/2027 : la liste est là tout de suite, avant
 * il fallait d'abord choisir entre scanner et chercher dans l'historique).
 *
 * La fenêtre reste ouverte : elle ajoute toute sa salle de bain d'une traite, et chaque
 * produit ajouté garde sa coche verte.
 */
import { type FC, useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, FlatList, Modal, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ProductLine } from '@/components/design/ProductLine'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { SearchBar } from '@/components/shared/SearchBar'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { useAuth } from '@/hooks/useAuth'
import { useMyScores } from '@/hooks/useMyScores'
import { useRoutine } from '@/hooks/useRoutine'
import { normalizeToken } from '@/lib/analysis/alternativesFilter'
import { loadAnalyses } from '@/lib/history/loadAnalyses'
import { runAfterModalClose } from '@/lib/navigation/afterModalClose'
import { addableProducts } from '@/lib/routine/addable'

/** À partir de là, on ne voit plus tout d'un coup d'œil : chercher sert. */
const MANY = 8

interface Props {
  visible: boolean
  onClose: () => void
  onOpenScanner: () => void
}

export const AddProductModal: FC<Props> = ({ visible, onClose, onOpenScanner }) => {
  const insets = useSafeAreaInsets()
  const { user } = useAuth()
  const userId = user?.id ?? null
  const { items: routine, addToRoutine } = useRoutine()
  const scores = useMyScores()
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState<string | null>(null)
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set())

  useEffect(() => {
    if (visible) return
    setSearch('')
    setAdded(new Set())
  }, [visible])

  // La liste de l'historique, telle quelle : déjà lue la plupart du temps.
  const { data, isLoading } = useQuery({
    queryKey: ['history', userId],
    enabled: visible && userId !== null,
    queryFn: () => loadAnalyses(userId as string),
  })
  const products = useMemo(() => addableProducts(data ?? [], routine, added), [data, routine, added])
  const shown = useMemo(() => {
    const words = normalizeToken(search).split(' ').filter(Boolean)
    if (words.length === 0) return products
    return products.filter((p) => {
      const name = normalizeToken(`${p.brand ?? ''} ${p.title}`)
      return words.every((w) => name.includes(w))
    })
  }, [products, search])

  const add = async (id: string) => {
    setAdding(id)
    try {
      await addToRoutine(id, 'daily')
      setAdded((known) => new Set(known).add(id))
    } catch {
      // `useRoutine` l'a dit à l'écran : la ligne redevient libre.
    } finally {
      setAdding(null)
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          haptic="none"
          pressScale={false}
          accessibilityLabel="Fermer"
        />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}>
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">
              Ajouter à ma routine
            </Text>
            <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Fermer">
              <Ionicons name="close" size={24} color={colors.ink} />
            </Pressable>
          </View>

          <Pressable
            style={styles.scan}
            onPress={() => {
              onClose()
              runAfterModalClose(onOpenScanner)
            }}
            accessibilityRole="button"
          >
            <Ionicons name="camera-outline" size={24} color={colors.rose} />
            <Text style={styles.scanText}>Vérifier un nouveau produit</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.inkLight} />
          </Pressable>

          {isLoading ? (
            <View style={styles.waiting}>
              <ActivityIndicator color={colors.rose} />
            </View>
          ) : products.length === 0 ? (
            <Text style={styles.none}>
              {(data?.length ?? 0) > 0 ? 'Tous tes produits vérifiés y sont déjà.' : 'Tes produits vérifiés apparaîtront ici.'}
            </Text>
          ) : (
            <>
              {products.length > MANY ? (
                <SearchBar value={search} onChangeText={setSearch} placeholder="Chercher un de mes produits" style={styles.search} />
              ) : (
                <Text style={styles.label}>Déjà vérifiés</Text>
              )}
              <FlatList
                style={styles.list}
                data={shown}
                keyExtractor={(p) => p.id}
                extraData={adding}
                renderItem={({ item, index }) => {
                  const done = added.has(item.id)
                  return (
                    <ProductLine
                      brand={item.brand}
                      name={item.title}
                      imageUrl={item.imageUrl}
                      rating={item.score}
                      score={scores.get(item.code ?? item.id) ?? null}
                      band={item.band}
                      busy={adding === item.id}
                      disabled={done || adding !== null}
                      divided={index > 0}
                      does={done ? 'Ajouté' : 'Ajouter'}
                      end={
                        <Ionicons
                          name={done ? 'checkmark-circle' : 'add-circle-outline'}
                          size={28}
                          color={done ? colors.success : colors.rose}
                        />
                      }
                      onPress={() => void add(item.id)}
                    />
                  )
                }}
                ListEmptyComponent={<Text style={styles.none}>Aucun de tes produits ne porte ce nom.</Text>}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              />
            </>
          )}
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  sheet: {
    maxHeight: '84%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: spacing.base,
    paddingRight: spacing.xs,
    paddingTop: spacing.md,
  },
  title: { ...typography.cardTitle, color: colors.ink, flexShrink: 1 },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  scan: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.base,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderMuted,
  },
  scanText: { flex: 1, fontFamily: fontFamilies.semiBold, fontSize: 16, lineHeight: 21, color: colors.ink },
  label: { ...typography.xsMedium, color: colors.inkMuted, marginTop: spacing.base, marginHorizontal: spacing.base },
  search: { marginTop: spacing.base, marginHorizontal: spacing.base },
  // Elle se plie à la hauteur de la fenêtre : la dernière ligne reste atteignable.
  list: { flexGrow: 0, flexShrink: 1 },
  waiting: { paddingVertical: spacing['3xl'], alignItems: 'center' },
  none: { ...typography.small, color: colors.inkMuted, padding: spacing.base },
})
