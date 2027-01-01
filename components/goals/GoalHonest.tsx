/** Ce qu'on ne promet pas, et d'où viennent les coches. */
import { useState, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { SectionHead } from '@/components/design/SectionHead'
import { WhiteCard } from '@/components/design/WhiteCard'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { HowSheet } from '@/components/shared/HowSheet'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import type { GoalHonest as Honest } from '@/lib/goals/contract'
import { GOALS } from '@/lib/goals/words'
import { HOW_LINK } from '@/lib/onboarding/promise'

/** Les lignes seules : aussi quand rien n'est trouvé. */
export const HonestLines: FC<{ honest: Honest }> = ({ honest }) => (
  <View>
    <SectionHead title={honest.title} />
    <WhiteCard padding={spacing.base} style={styles.lines}>
      {honest.lines.map((l) => (
        <Text key={l} style={styles.line}>{l}</Text>
      ))}
    </WhiteCard>
  </View>
)

export const GoalHonest: FC<{ honest: Honest | null }> = ({ honest }) => {
  const [how, setHow] = useState(false)
  return (
    <View>
      {honest ? <HonestLines honest={honest} /> : null}
      <Text style={[styles.notPromise, honest && styles.after]}>{GOALS.notPromise}</Text>
      <Pressable style={styles.link} onPress={() => setHow(true)} accessibilityRole="button">
        <Text style={styles.linkText}>{HOW_LINK}</Text>
      </Pressable>
      <HowSheet visible={how} onClose={() => setHow(false)} source={null} />
    </View>
  )
}

const styles = StyleSheet.create({
  lines: { gap: spacing.md },
  line: { ...typography.small, color: colors.ink },
  notPromise: { ...typography.xs, color: colors.inkMuted, textAlign: 'center' },
  after: { marginTop: spacing.md },
  link: { minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: spacing.base },
  linkText: { ...typography.smallSemiBold, color: colors.roseDeep, textAlign: 'center' },
})
