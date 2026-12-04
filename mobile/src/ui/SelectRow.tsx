import { Check, ChevronDown } from 'lucide-react-native'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { haptic } from '../lib/haptics'
import { useTheme } from '../theme/ThemeProvider'
import { radius, space } from '../theme/tokens'
import { PickerDialog } from './PickerDialog'
import { Touchable } from './Pressable'
import { Text } from './Text'

export interface SelectOption {
  value: string
  label: string
}

/**
 * A row in a grouped box that answers with one of a few options: the label,
 * the chosen value in a soft pill with a chevron, and on a tap a short menu
 * in the middle of the screen with a check by the current choice.
 */
export function SelectRow({
  label,
  options,
  selected,
  onSelect,
}: {
  label: string
  options: SelectOption[]
  selected: string
  onSelect: (value: string) => void
}) {
  const { colors } = useTheme()
  const [open, setOpen] = useState(false)
  const current = options.find((o) => o.value === selected)
  return (
    <>
      <Touchable
        feedback="ripple"
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? ''}`}
        style={styles.row}
      >
        <Text variant="label" tone="onSurfaceVariant" style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        <View style={[styles.value, { backgroundColor: colors.surfaceContainer }]}>
          <Text variant="label" tone={current ? 'onSurface' : 'muted'} numberOfLines={1}>
            {current?.label ?? 'בחירה'}
          </Text>
          <ChevronDown size={16} color={colors.onSurfaceVariant} strokeWidth={2.2} />
        </View>
      </Touchable>
      <PickerDialog visible={open} onClose={() => setOpen(false)} title={label}>
        <View style={[styles.menu, { borderColor: colors.outline }]}>
          {options.map((o, i) => {
            const on = o.value === selected
            return (
              <Touchable
                key={o.value}
                feedback="ripple"
                onPress={() => {
                  haptic.tick()
                  setOpen(false)
                  if (!on) onSelect(o.value)
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                style={[
                  styles.option,
                  i > 0 && { borderTopColor: colors.outline, borderTopWidth: StyleSheet.hairlineWidth },
                  on && { backgroundColor: colors.surfaceContainer },
                ]}
              >
                <Text variant={on ? 'bodyStrong' : 'body'} style={styles.flex}>
                  {o.label}
                </Text>
                {on ? <Check size={20} color={colors.primary} strokeWidth={2.4} /> : null}
              </Touchable>
            )
          })}
        </View>
      </PickerDialog>
    </>
  )
}

const styles = StyleSheet.create({
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg },
  label: { flex: 1 },
  value: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    height: 36,
    paddingStart: space.md,
    paddingEnd: space.sm,
    borderRadius: radius.full,
  },
  menu: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  option: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg },
  flex: { flex: 1 },
})
