import { useContext, useState, type ReactNode } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { Easing, FadeInDown } from 'react-native-reanimated'
import { motion } from '../theme/tokens'
import { ScreenOpenedAt } from './Screen'

/**
 * A row that was added while the screen was already open rises in; anything
 * that was there when the screen opened is a plain view.
 *
 * No layout or exit animation: a layout transition on every row made each
 * list measure all of its rows again on every change, and an exit kept a
 * deleted row's view alive for the length of the fade.
 */
export function Appear({ index = 0, children, style }: { index?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const openedAt = useContext(ScreenOpenedAt)
  const [animate] = useState(() => Date.now() - openedAt > 700)
  if (!animate) return <View style={style}>{children}</View>
  return (
    <Animated.View
      entering={FadeInDown.duration(motion.standard)
        .delay(Math.min(index, 8) * 40)
        .easing(Easing.out(Easing.cubic))
        .withInitialValues({ opacity: 0, transform: [{ translateY: 14 }] })}
      style={style}
    >
      {children}
    </Animated.View>
  )
}
