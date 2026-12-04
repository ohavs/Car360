import { Pressable as RNPressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { useTheme } from '../theme/ThemeProvider'
import { pressScale, spring } from '../theme/tokens'
import { fixed } from '../theme/fixed'

const AnimatedPressable = Animated.createAnimatedComponent(RNPressable)

export interface TouchableProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>
  /** ripple tint; defaults to the text colour of the surface it sits on */
  rippleColor?: string
  /** ripple that spreads beyond the bounds (icon buttons) */
  borderless?: boolean
  /**
   * How a press shows:
   * - scale (default): the thing itself sinks and springs back on TAP —
   *   buttons, cards, tiles, chips, images
   * - ripple: the Android ink, only for full-width list rows
   * - none: no visual (the target shows its own state, e.g. tabs)
   */
  feedback?: 'ripple' | 'scale' | 'none'
  /** a large surface (card, tile) sinks less */
  large?: boolean
}

/** Every tappable thing goes through here, so every one of them answers a
 *  touch the same way, in the theme's colours — never the grey default. */
export function Touchable({ feedback = 'scale', ...props }: TouchableProps) {
  if (feedback === 'scale') return <ScaleTouchable {...props} />
  const { style, rippleColor, borderless = false, disabled, large: _large, ...rest } = props
  return (
    <RippleTouchable
      style={style}
      rippleColor={rippleColor}
      borderless={borderless}
      disabled={disabled}
      ripple={feedback === 'ripple'}
      {...rest}
    />
  )
}

function RippleTouchable({
  style,
  rippleColor,
  borderless = false,
  disabled,
  ripple,
  ...props
}: Omit<TouchableProps, 'feedback'> & { ripple: boolean }) {
  const { dark } = useTheme()
  const color = rippleColor ?? (dark ? fixed.ripple.dark : fixed.ripple.light)
  return (
    <RNPressable
      android_ripple={disabled || !ripple ? undefined : { color, borderless, foreground: true }}
      disabled={disabled}
      style={[{ overflow: borderless ? 'visible' : 'hidden' }, style]}
      {...props}
    />
  )
}

function ScaleTouchable({
  style,
  onPressIn,
  onPressOut,
  disabled,
  rippleColor: _rippleColor,
  borderless: _borderless,
  large = false,
  ...props
}: Omit<TouchableProps, 'feedback'>) {
  const pressed = useSharedValue(0)
  const depth = 1 - (large ? pressScale.large : pressScale.regular)
  const animated = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - pressed.value * depth }],
  }))
  return (
    <AnimatedPressable
      disabled={disabled}
      onPressIn={(e) => {
        pressed.value = withSpring(1, spring.tap)
        onPressIn?.(e)
      }}
      onPressOut={(e) => {
        pressed.value = withSpring(0, spring.tap)
        onPressOut?.(e)
      }}
      style={[style, animated]}
      {...props}
    />
  )
}
