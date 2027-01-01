/** Le haut de « Pour toi » : ce qu'on a trouvé, la preuve du travail, et ce qu'elle veut. */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { SaidText } from '@/components/goals/parts'
import { SectionHead } from '@/components/design/SectionHead'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import type { GoalWants, Said } from '@/lib/goals/contract'
import { GOALS } from '@/lib/goals/words'

export const GoalHead: FC<{ title: Said; proof: string; wants: GoalWants; onChange: () => void }> = ({ title, proof, wants, onChange }) => (
  <View>
    <View style={styles.top}>
      <SaidText said={title} style={styles.title} />
      <Text style={styles.proof} textBreakStrategy="balanced">{proof}</Text>
    </View>
    <SectionHead title={wants.title} action={GOALS.change} onAction={onChange} />
    <View style={styles.wants}>
      {wants.items.map((w) => (
        <View key={w.key} style={styles.want}>
          {w.ticked ? <Ionicons name="checkmark" size={18} color={colors.rating.vert.DEFAULT} /> : null}
          <Text style={[styles.wantText, !w.ticked && styles.wantOff]}>{w.label}</Text>
        </View>
      ))}
    </View>
  </View>
)

const styles = StyleSheet.create({
  top: { gap: spacing.sm, marginBottom: spacing.lg },
  title: { ...typography.cardTitle, color: colors.ink, textAlign: 'center' },
  proof: { ...typography.small, color: colors.inkMuted, textAlign: 'center' },
  wants: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  want: {
    maxWidth: '100%',
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.lg + 2,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  wantText: { ...typography.small, color: colors.ink, flexShrink: 1 },
  wantOff: { color: colors.inkMuted },
})
