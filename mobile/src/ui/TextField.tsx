import { BottomSheetTextInput } from '@gorhom/bottom-sheet'
import { X, type LucideIcon } from 'lucide-react-native'
import { createContext, forwardRef, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { I18nManager, StyleSheet, TextInput, View, type TextInputProps, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated'
import { useTheme } from '../theme/ThemeProvider'
import { motion, radius, space, type } from '../theme/tokens'
import { Touchable } from './Pressable'
import { Text } from './Text'

/** Set by Sheet: inputs inside a bottom sheet must use its keyboard-aware input. */
export const InSheetContext = createContext(false)

export interface TextFieldProps extends Omit<TextInputProps, 'style' | 'placeholderTextColor'> {
  label: string
  /** shown under the field; replaced by `error` when there is one */
  hint?: string
  error?: string | null
  leadingIcon?: LucideIcon
  /** text inside the field after the value, e.g. ₪ or ק״מ */
  suffix?: string
  /** trailing element instead of the clear button (e.g. an action) */
  trailing?: ReactNode
  /** content that always reads left-to-right: plate, VIN, phone, email, links */
  ltr?: boolean
  clearable?: boolean
  style?: StyleProp<ViewStyle>
}

/** Outlined Material 3 text field: the label sits inside the field and floats
 *  to the border on focus or once there is a value; errors appear inline
 *  under the field instead of in a toast. */
export const TextField = forwardRef<TextInput, TextFieldProps>(function TextField(
  {
    label,
    hint,
    error,
    leadingIcon: Icon,
    suffix,
    trailing,
    ltr = false,
    clearable = true,
    multiline,
    value,
    onChangeText,
    onFocus,
    onBlur,
    editable = true,
    style,
    ...inputProps
  },
  ref,
) {
  const { colors } = useTheme()
  const inSheet = useContext(InSheetContext)
  const [focused, setFocused] = useState(false)
  const filled = Boolean(value && value.length > 0)
  const up = focused || filled

  // Where the label rests (inside the field, or up on its border) is plain
  // React state, so it is right on every render. The move between the two is
  // only a transform that starts at the old place and settles to nothing: an
  // animated top/fontSize could be lost on a re-render and leave the label
  // sitting on top of the value.
  const shift = useSharedValue(0)
  const grow = useSharedValue(1)
  const wasUp = useRef(up)
  useEffect(() => {
    if (wasUp.current === up) return
    wasUp.current = up
    const timing = { duration: motion.fast }
    shift.value = withSequence(withTiming(up ? LABEL_TRAVEL : -LABEL_TRAVEL, { duration: 0 }), withTiming(0, timing))
    grow.value = withSequence(withTiming(up ? 16 / 12 : 12 / 16, { duration: 0 }), withTiming(1, timing))
  }, [up, shift, grow])

  const labelMotion = useAnimatedStyle(() => ({
    transform: [{ translateY: shift.value }, { scale: grow.value }],
  }))

  const borderColor = error ? colors.danger : focused ? colors.brand : colors.outline
  const labelColor = error ? colors.danger : focused ? colors.brand : colors.muted
  const Input = inSheet ? BottomSheetTextInput : TextInput

  return (
    <View style={style}>
      <View
        style={[
          styles.box,
          multiline && styles.multiline,
          { borderColor, borderWidth: focused || error ? 2 : 1, backgroundColor: colors.surface },
          !editable && { opacity: 0.55 },
        ]}
      >
        {Icon && <Icon size={20} color={focused ? colors.brand : colors.muted} strokeWidth={1.9} />}
        <View style={styles.inputWrap}>
          <Animated.Text
            pointerEvents="none"
            numberOfLines={1}
            style={[
              styles.label,
              up ? styles.labelUp : styles.labelDown,
              { fontFamily: type.label.fontFamily, fontWeight: '600', color: labelColor, backgroundColor: colors.surface },
              labelMotion,
            ]}
          >
            {label}
          </Animated.Text>
          <Input
            ref={ref as never}
            value={value}
            onChangeText={onChangeText}
            editable={editable}
            multiline={multiline}
            onFocus={(e) => {
              setFocused(true)
              onFocus?.(e)
            }}
            onBlur={(e) => {
              setFocused(false)
              onBlur?.(e)
            }}
            accessibilityLabel={label}
            accessibilityHint={error ?? hint}
            placeholderTextColor={colors.muted}
            cursorColor={colors.brand}
            selectionColor={colors.brandContainer}
            selectionHandleColor={colors.brand}
            underlineColorAndroid="transparent"
            maxFontSizeMultiplier={1.3}
            textAlignVertical={multiline ? 'top' : 'center'}
            style={[
              styles.input,
              type.body,
              { color: colors.onSurface },
              multiline && styles.inputMultiline,
              ltr && styles.ltr,
            ]}
            {...inputProps}
          />
        </View>
        {suffix ? (
          <Text variant="label" tone="muted">
            {suffix}
          </Text>
        ) : null}
        {trailing ??
          (clearable && filled && editable && focused ? (
            <Touchable
              borderless
              onPress={() => onChangeText?.('')}
              accessibilityRole="button"
              accessibilityLabel={`ניקוי ${label}`}
              style={styles.clear}
            >
              <X size={18} color={colors.muted} strokeWidth={2.2} />
            </Touchable>
          ) : null)}
      </View>
      {error || hint ? (
        <Text variant="caption" tone={error ? 'danger' : 'muted'} style={styles.support}>
          {error ?? hint}
        </Text>
      ) : null}
    </View>
  )
})

/** how far the label travels from inside the field to its border */
const LABEL_TRAVEL = 25

const styles = StyleSheet.create({
  box: {
    minHeight: 56,
    borderRadius: radius.field,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
  },
  multiline: {
    alignItems: 'flex-start',
    paddingVertical: space.md,
  },
  inputWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  label: {
    position: 'absolute',
    start: -4,
    paddingHorizontal: 4,
    maxWidth: '100%',
    // grows and shrinks from its start edge, where it lines up with the value
    transformOrigin: I18nManager.isRTL ? 'right center' : 'left center',
  },
  labelDown: { top: 16, fontSize: 16 },
  labelUp: { top: 16 - LABEL_TRAVEL, fontSize: 12 },
  input: {
    minHeight: 54,
    paddingVertical: 0,
    paddingHorizontal: 0,
  },
  inputMultiline: {
    minHeight: 96,
    maxHeight: 180,
    paddingTop: space.md,
  },
  // Android lays digits and Latin out LTR on its own; alignment stays with
  // the RTL layout so every field lines up on the same edge
  ltr: {
    writingDirection: 'ltr',
  },
  clear: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  support: {
    marginTop: space.xs,
    paddingHorizontal: space.lg,
  },
})
