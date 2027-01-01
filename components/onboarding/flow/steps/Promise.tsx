/**
 * « Regarde devant. Qu'est-ce qu'il te promet ? » (31/12/2026), juste après le
 * scan. Une seule réponse, cochée d'avance quand le nom du produit la donne.
 *
 * C'est la question qu'elle s'est posée en l'achetant : l'écran suivant y répond
 * avec sa liste d'ingrédients, déjà en train d'être lue pendant celui-ci.
 *
 * La promesse choisie, ou écrite, reste dans le téléphone : elle ne part jamais dans la mesure
 * (« anti-imperfections » en dit déjà trop sur la personne).
 */

import { useEffect, useMemo, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { productFamily } from '@/lib/onboarding/product'
import { otherText } from '@/lib/onboarding/other'
import { guessPromise, PROMISE_OPTIONS, writtenPromise } from '@/lib/onboarding/promise'
import { unbroken } from '@/lib/utils/unbroken'
import { useOther } from '@/components/shared/OtherAnswer'
import { ProductPhoto } from '@/components/onboarding/flow/product'
import { readIngredients } from '@/components/onboarding/flow/useIngredientRead'
import {
  Cascade,
  Chip,
  Gap,
  PerleBubble,
  PrimaryButton,
  StepLayout,
  fitFont,
  fitSize,
  useFit,
} from '@/components/onboarding/flow/ui'
import type { ScannedProduct } from '@/lib/onboarding/draft'
import type { StepProps } from '@/components/onboarding/flow/types'

/** Le devant du flacon : la photo en grand, la marque, le nom. */
const Front: FC<{ product: ScannedProduct }> = ({ product }) => {
  const fit = useFit()
  const name = fitFont(17, fit)
  return (
    <View style={[styles.front, { paddingVertical: fitSize(16, fit), gap: fitSize(10, fit) }]}>
      <ProductPhoto uri={product.imageUrl} size={fitSize(128, fit)} />
      <View style={styles.frontTexts}>
        {product.brand ? (
          <Text style={[styles.brand, { fontSize: fitFont(13.5, fit) }]} numberOfLines={1}>
            {product.brand}
          </Text>
        ) : null}
        <Text style={[styles.name, { fontSize: name, lineHeight: Math.round(name * 1.26) }]} numberOfLines={2}>
          {unbroken(product.name)}
        </Text>
      </View>
    </View>
  )
}

const Already: FC<{ shown: boolean }> = ({ shown }) => (
  <Text
    style={[styles.already, { fontSize: fitFont(14, useFit()) }, !shown && styles.hidden]}
    accessibilityElementsHidden={!shown}
    importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
  >
    Son nom le dit déjà. Tu peux changer.
  </Text>
)

export const PromiseStep: FC<StepProps> = ({ draft, update, next }) => {
  const p = draft.scanned
  const family = p ? productFamily(p) : 'autre'
  const guessed = useMemo(() => (p && family !== 'autre' ? guessPromise(p.name, family) : null), [p, family])

  useEffect(() => {
    // La liste se lit pendant qu'elle répond : le verdict arrive sans attente.
    if (p) void readIngredients(p)
    if (draft.promise === undefined && guessed) update({ promise: guessed })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Ses mots ramènent à une promesse connue quand c'est possible (« contre les boutons »).
  // Sinon, l'écran suivant dit que la liste ne permet pas d'y répondre.
  const other = useOther({
    question: 'promise',
    value: draft.promiseOther,
    onChange: (t) => {
      const text = otherText(t)
      update({ promiseOther: t, promise: text && family !== 'autre' ? writtenPromise(text, family) : undefined })
    },
    onOpen: () => (otherText(draft.promiseOther) ? undefined : update({ promise: undefined })),
  })
  if (!p || family === 'autre') return null
  const picked = other.open ? undefined : draft.promise

  return (
    <StepLayout footer={<PrimaryButton label="Voir ce qu'il y a derrière" onPress={next} disabled={!draft.promise} />}>
      <Front product={p} />
      <Gap h={16} />
      <PerleBubble>Regarde devant. Qu'est-ce qu'il te promet ?</PerleBubble>
      <Gap h={guessed ? 10 : 16} />
      {guessed ? <Already shown={picked === guessed} /> : null}
      <Gap h={guessed ? 8 : 0} />
      <Cascade step={45} style={styles.grid} itemStyle={styles.cell}>
        {[
          ...PROMISE_OPTIONS[family].map((o) => (
            <Chip
              key={o.key}
              label={o.label}
              fill
              dashed={o.key === 'autre'}
              selected={picked === o.key}
              onPress={() => {
                other.close()
                update({ promise: o.key })
              }}
            />
          )),
          <Chip key="other" label={other.label} fill selected={other.open} onPress={other.toggle} />,
        ]}
      </Cascade>
      {other.field ? <Gap h={10} /> : null}
      {other.field}
    </StepLayout>
  )
}

const styles = StyleSheet.create({
  front: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 18,
  },
  frontTexts: { alignItems: 'center', gap: 2 },
  brand: { fontFamily: fontFamilies.medium, color: colors.inkMuted, textAlign: 'center' },
  name: { fontFamily: fontFamilies.semiBold, color: colors.ink, textAlign: 'center' },
  already: { fontFamily: fontFamilies.regular, color: colors.inkMuted, textAlign: 'center' },
  hidden: { opacity: 0 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cell: { flexGrow: 1, flexBasis: '46%' },
})
