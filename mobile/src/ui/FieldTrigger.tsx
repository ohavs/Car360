import { ChevronDown, type LucideIcon } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { useTheme } from '../theme/ThemeProvider'
import { radius, space } from '../theme/tokens'
import { Touchable } from './Pressable'
import { Text } from './Text'

/** The closed state shared by every picker: an outlined field like
 *  TextField, its label floated above the chosen value, and a trailing icon. */
export function FieldTrigger({
  label,
  valueText,
  placeholder,
  icon: Icon = ChevronDown,
  onPress,
  error,
  hint,
  trailing,
  showIcon = true,
}: {
  label: string
  valueText?: string
  placeholder?: string
  icon?: LucideIcon
  onPress: () => void
  error?: string | null
  hint?: string
  trailing?: ReactNode
  /** false: the trailing control stands in for the icon (narrow fields) */
  showIcon?: boolean
}) {
  const { colors } = useTheme()
  const filled = Boolean(valueText)
  return (
    <View>
      <Touchable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${valueText ?? placeholder ?? 'לא נבחר'}`}
        style={[
          styles.trigger,
          { backgroundColor: colors.surface, borderColor: error ? colors.danger : colors.outline, borderWidth: error ? 2 : 1 },
        ]}
      >
        <View style={styles.triggerText}>
          {filled ? (
            <Text variant="caption" tone={error ? 'danger' : 'muted'} numberOfLines={1}>
              {label}
            </Text>
          ) : null}
          <Text variant="body" tone={filled ? 'onSurface' : 'muted'} numberOfLines={1}>
            {filled ? valueText : (placeholder ?? label)}
          </Text>
        </View>
        {trailing}
        {showIcon && <Icon size={20} color={colors.onSurfaceVariant} strokeWidth={2} />}
      </Touchable>
      {error || hint ? (
        <Text variant="caption" tone={error ? 'danger' : 'muted'} style={styles.support}>
          {error ?? hint}
        </Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  trigger: {
    minHeight: 56,
    borderRadius: radius.field,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  triggerText: {
    flex: 1,
  },
  support: {
    marginTop: space.xs,
    paddingHorizontal: space.lg,
  },
})
