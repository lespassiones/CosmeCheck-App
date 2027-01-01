/**
 * Un titre de carte sur UNE ligne, d'un bord à l'autre (Brian, 01/01/2027).
 *
 * On mesure, on ne devine pas : la place dépend du téléphone et de la taille de texte
 * choisie dans ses réglages. La ligne garde sa hauteur pendant la mesure : rien ne saute.
 */
import { useState, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { colors } from '@/constants/colors'
import { typography } from '@/constants/typography'
import { fitOneLine } from '@/lib/offer/oneLine'
import type { Said } from '@/lib/offer/words'

export const OneLineTitle: FC<{
  title: Said
  short?: Said
  /** À côté d'un bouton : calé à gauche. */
  left?: boolean
}> = ({ title, short = title, left = false }) => {
  const [room, setRoom] = useState(0)
  const [widths, setWidths] = useState<Record<string, number>>({})
  const long = widths[title.text]
  const less = widths[short.text]
  const fit = room && long && less ? fitOneLine(room, long, less) : null
  const { text, strong } = fit?.which === 'short' ? short : title
  const at = text.indexOf(strong)

  return (
    <View onLayout={(e) => setRoom(e.nativeEvent.layout.width)}>
      {/* Invisibles et muets : seulement pour connaître leur largeur. */}
      <View style={styles.ruler} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {[...new Set([title.text, short.text])].map((words) => (
          <Text
            key={words}
            style={styles.title}
            onLayout={(e) => {
              const { width } = e.nativeEvent.layout
              setWidths((known) => (known[words] === width ? known : { ...known, [words]: width }))
            }}
          >
            {words}
          </Text>
        ))}
      </View>
      <Text
        style={[styles.title, !left && styles.shown, fit ? { fontSize: fit.size } : styles.waiting]}
        numberOfLines={1}
        accessibilityRole="header"
      >
        {text.slice(0, at)}
        <Text style={styles.strong}>{strong}</Text>
        {text.slice(at + strong.length)}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  ruler: { position: 'absolute', width: 2000, alignItems: 'flex-start', opacity: 0 },
  title: { ...typography.cardTitle, color: colors.ink },
  shown: { textAlign: 'center' },
  waiting: { opacity: 0 },
  strong: { color: colors.roseDeep },
})
