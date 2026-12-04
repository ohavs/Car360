import { forwardRef } from 'react'
import { StyleSheet, View, type TextInput } from 'react-native'
import { TextField, type TextFieldProps } from './TextField'
import { Text } from './Text'
import { radius, space } from '../theme/tokens'
import { fixed } from '../theme/fixed'

/** Israeli plate: typed as digits, shown as 12-345-67 / 123-45-678. */
export function formatPlateInput(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 8)
  if (d.length <= 2) return d
  if (d.length <= 7) {
    // 7 digits: 2-3-2 while typing
    return [d.slice(0, 2), d.slice(2, 5), d.slice(5)].filter(Boolean).join('-')
  }
  return `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}`
}

export const PlateField = forwardRef<TextInput, Omit<TextFieldProps, 'keyboardType'>>(function PlateField(
  { value, onChangeText, ...props },
  ref,
) {
  return (
    <TextField
      ref={ref}
      {...props}
      ltr
      value={value ? formatPlateInput(value) : ''}
      onChangeText={(t) => onChangeText?.(t.replace(/\D/g, ''))}
      keyboardType="number-pad"
      maxLength={10}
    />
  )
})

/** The yellow Israeli licence plate, for display. */
export function Plate({ plate, size = 'regular' }: { plate: string; size?: 'regular' | 'large' }) {
  return (
    <View style={[styles.plate, size === 'large' && styles.plateLarge]}>
      <Text variant={size === 'large' ? 'headline' : 'label'} style={styles.plateText}>
        {formatPlateInput(plate)}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  plate: {
    alignSelf: 'center',
    backgroundColor: fixed.plate.yellow,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: fixed.plate.edge,
    paddingHorizontal: space.md,
    paddingVertical: 3,
  },
  plateLarge: {
    borderRadius: radius.md,
    paddingHorizontal: space.xl,
    paddingVertical: space.sm,
  },
  plateText: {
    color: fixed.plate.text,
    letterSpacing: 2,
  },
})
