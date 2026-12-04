import { useRouter } from 'expo-router'
import { CheckCircle2 } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'
import type { DerivedReminder } from '@shared/types'
import { dueLabel, dueStatus, formatDate } from '@shared/utils'
import { useTheme } from '../../theme/ThemeProvider'
import { icon, radius, space } from '../../theme/tokens'
import { Card, StatusDot, Text, Touchable } from '../../ui'
import type { QuickAction } from '../reminders/useReminderOpener'

/**
 * The first answer on the home screen: what needs action, most urgent first,
 * each with the action itself on its row (done, renew, update). A tap on the
 * row opens it for anything else. A single quiet line when nothing is due.
 */
export function AttentionCard({
  reminders,
  max = 3,
  onOpen,
  action,
}: {
  reminders: DerivedReminder[]
  max?: number
  onOpen: (r: DerivedReminder) => void
  action: (r: DerivedReminder) => QuickAction
}) {
  const { colors } = useTheme()
  const router = useRouter()
  const due = reminders.filter((r) => r.daysLeft <= 30)

  if (due.length === 0) {
    return (
      <View style={styles.allGood}>
        <CheckCircle2 size={icon.sm} color={colors.success} strokeWidth={2.2} />
        <Text variant="label" tone="onSurfaceVariant">
          הכל מסודר — אין מה שדורש טיפול
        </Text>
      </View>
    )
  }

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text variant="label" tone="onSurfaceVariant" style={styles.flex}>
          דורש תשומת לב
        </Text>
        {due.length > max && (
          <Touchable borderless onPress={() => router.push('/reminders')} accessibilityRole="button" style={styles.all}>
            <Text variant="label" tone="brand">
              {`הכול (${due.length})`}
            </Text>
          </Touchable>
        )}
      </View>
      <Card padded={false}>
        {due.slice(0, max).map((r, i) => {
          const tone = dueStatus(r.dueDate)
          const act = action(r)
          const ActIcon = act.icon
          return (
            <View key={r.key}>
              {i > 0 && <View style={[styles.divider, { backgroundColor: colors.outline }]} />}
              <Touchable
                feedback="ripple"
                onPress={() => onOpen(r)}
                accessibilityRole="button"
                accessibilityLabel={`${r.title}, ${dueLabel(r.dueDate)}`}
                style={styles.row}
              >
                <StatusDot tone={tone} />
                <View style={styles.flex}>
                  <Text variant="label" numberOfLines={1}>
                    {r.title}
                  </Text>
                  <Text variant="caption" tone={tone === 'danger' ? 'danger' : 'muted'} numberOfLines={1}>
                    {`${dueLabel(r.dueDate)} · ${formatDate(r.dueDate)}`}
                  </Text>
                </View>
                <Touchable
                  onPress={act.run}
                  accessibilityRole="button"
                  accessibilityLabel={`${act.label}: ${r.title}`}
                  hitSlop={6}
                  style={[styles.action, { backgroundColor: colors.surfaceContainer }]}
                >
                  <ActIcon size={icon.sm} color={colors.onSurface} strokeWidth={2.4} />
                  <Text variant="label">{act.label}</Text>
                </Touchable>
              </Touchable>
            </View>
          )
        })}
      </Card>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  allGood: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingVertical: space.xs,
  },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xs },
  all: { paddingHorizontal: space.sm, minHeight: 32, justifyContent: 'center' },
  flex: { flex: 1 },
  divider: { height: StyleSheet.hairlineWidth, marginStart: space.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingStart: space.lg,
    paddingEnd: space.md,
    paddingVertical: space.sm,
    minHeight: 60,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    height: 36,
    paddingHorizontal: space.md,
    borderRadius: radius.full,
  },
})
