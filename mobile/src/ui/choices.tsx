import { Check, type LucideIcon } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { I18nManager, StyleSheet, View } from 'react-native'
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { haptic } from '../lib/haptics'
import { useTheme } from '../theme/ThemeProvider'
import { radius, space, spring } from '../theme/tokens'
import { Touchable } from './Pressable'
import { Text } from './Text'

/* ------------------------------- Switch -------------------------------- */

const TRACK_W = 52
const TRACK_H = 32
const TRAVEL = TRACK_W - TRACK_H

/** Material 3 switch: the thumb grows and shows a check when on. On sits at
 *  the end of the row — the left edge in RTL. */
export function Switch({
  value,
  onValueChange,
  label,
  disabled = false,
}: {
  value: boolean
  onValueChange: (value: boolean) => void
  /** read by TalkBack */
  label: string
  disabled?: boolean
}) {
  const { colors } = useTheme()
  const progress = useSharedValue(value ? 1 : 0)

  useEffect(() => {
    progress.value = withSpring(value ? 1 : 0, spring.snap)
  }, [value, progress])

  const direction = I18nManager.isRTL ? -1 : 1
  const track = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [colors.surfaceContainer, colors.brand]),
    borderColor: interpolateColor(progress.value, [0, 1], [colors.muted, colors.brand]),
  }))
  const thumb = useAnimatedStyle(() => {
    const size = 16 + progress.value * 8
    return {
      width: size,
      height: size,
      borderRadius: size / 2,
      transform: [{ translateX: direction * (progress.value * TRAVEL + (1 - progress.value) * 4) }],
      backgroundColor: interpolateColor(progress.value, [0, 1], [colors.muted, colors.onBrand]),
    }
  })

  return (
    <Touchable
      borderless
      disabled={disabled}
      onPress={() => {
        haptic.light()
        onValueChange(!value)
      }}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      hitSlop={8}
      style={disabled && styles.disabled}
    >
      <Animated.View style={[styles.track, track]}>
        <Animated.View style={[styles.thumb, thumb]}>
          {value && <Check size={14} color={colors.brand} strokeWidth={3} />}
        </Animated.View>
      </Animated.View>
    </Touchable>
  )
}

/* -------------------------- Segmented buttons -------------------------- */

export interface ChoiceOption<T extends string> {
  value: T
  label: string
  icon?: LucideIcon
}

/**
 * 2–4 mutually exclusive options, all visible, one tap. The chosen one is an
 * ink thumb that slides to the new option on the SNAP spring, rather than
 * jumping.
 */
export function ModeSwitch<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T
  onChange: (value: T) => void
  options: ChoiceOption<T>[]
  /** read by TalkBack for the group */
  label: string
}) {
  const { colors } = useTheme()
  const [width, setWidth] = useState(0)
  const index = Math.max(0, options.findIndex((o) => o.value === value))
  const segment = width > 0 ? (width - 2 * SWITCH_PAD) / options.length : 0
  const x = useSharedValue(index)
  useEffect(() => {
    x.value = withSpring(index, spring.snap)
  }, [index, x])
  const direction = I18nManager.isRTL ? -1 : 1
  const thumb = useAnimatedStyle(() => ({ width: segment, transform: [{ translateX: direction * x.value * segment }] }))

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.switch, { backgroundColor: colors.surfaceContainer }]}
    >
      {segment > 0 && <Animated.View style={[styles.switchThumb, { backgroundColor: colors.primary }, thumb]} />}
      {options.map((o) => {
        const active = o.value === value
        const tint = active ? colors.onPrimary : colors.onSurfaceVariant
        return (
          <Touchable
            key={o.value}
            borderless
            onPress={() => {
              if (active) return
              haptic.light()
              onChange(o.value)
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={o.label}
            style={styles.switchOption}
          >
            {o.icon ? <o.icon size={16} color={tint} strokeWidth={2.2} /> : null}
            <Text variant="label" numberOfLines={1} style={{ color: tint }}>
              {o.label}
            </Text>
          </Touchable>
        )
      })}
    </View>
  )
}

const SWITCH_PAD = 4

/* -------------------------------- Chips -------------------------------- */

/** A selectable chip: a check appears when it is on. */
export function Chip({
  label,
  selected = false,
  onPress,
  icon: Icon,
}: {
  label: string
  selected?: boolean
  onPress: () => void
  icon?: LucideIcon
}) {
  const { colors } = useTheme()
  return (
    <Touchable
      onPress={() => {
        haptic.light()
        onPress()
      }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={[
        styles.chip,
        selected
          ? { backgroundColor: colors.brandContainer, borderColor: colors.brandContainer }
          : { backgroundColor: colors.surface, borderColor: colors.outline },
      ]}
    >
      {selected ? (
        <Check size={16} color={colors.onSurface} strokeWidth={2.6} />
      ) : Icon ? (
        <Icon size={16} color={colors.onSurfaceVariant} strokeWidth={2} />
      ) : null}
      <Text variant="label" tone={selected ? 'onSurface' : 'onSurfaceVariant'}>
        {label}
      </Text>
    </Touchable>
  )
}

const styles = StyleSheet.create({
  switch: { height: 48, flexDirection: 'row', borderRadius: radius.full, padding: SWITCH_PAD },
  switchThumb: { position: 'absolute', top: SWITCH_PAD, bottom: SWITCH_PAD, start: SWITCH_PAD, borderRadius: radius.full },
  switchOption: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs },
  disabled: {
    opacity: 0.4,
  },
  track: {
    width: TRACK_W,
    height: TRACK_H,
    borderRadius: TRACK_H / 2,
    borderWidth: 2,
    justifyContent: 'center',
  },
  thumb: {
    position: 'absolute',
    start: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    minHeight: 36,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: space.md,
  },
  chipRow: {
    gap: space.sm,
    paddingHorizontal: space.lg,
  },
})
