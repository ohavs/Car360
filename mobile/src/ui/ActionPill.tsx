import type { LucideIcon } from 'lucide-react-native'
import { StyleSheet } from 'react-native'
import { useTheme } from '../theme/ThemeProvider'
import { icon, radius, space } from '../theme/tokens'
import { Touchable } from './Pressable'
import { Text } from './Text'

/** The one thing a row most likely wants (done, renew), at its end. */
export function ActionPill({
  icon: Icon,
  label,
  onPress,
  accessibilityLabel,
}: {
  icon: LucideIcon
  label: string
  onPress: () => void
  accessibilityLabel?: string
}) {
  const { colors } = useTheme()
  return (
    <Touchable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={6}
      style={[styles.pill, { backgroundColor: colors.surfaceContainer }]}
    >
      <Icon size={icon.sm} color={colors.onSurface} strokeWidth={2.4} />
      <Text variant="label">{label}</Text>
    </Touchable>
  )
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    height: 36,
    paddingHorizontal: space.md,
    borderRadius: radius.full,
  },
})
