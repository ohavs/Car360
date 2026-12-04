import { ChevronDown } from 'lucide-react-native'
import { useState, type ReactNode } from 'react'
import { StyleSheet } from 'react-native'
import Animated, { FadeIn, LinearTransition, useAnimatedStyle, withSpring } from 'react-native-reanimated'
import { haptic } from '../lib/haptics'
import { readPref, writePref } from '../lib/storage'
import { useTheme } from '../theme/ThemeProvider'
import { space, spring } from '../theme/tokens'
import { Touchable } from './Pressable'
import { Text } from './Text'

/**
 * A titled section that folds away. Whether it is open is remembered on the
 * device under `storeKey`, so the screen comes back the way it was left.
 * `forceOpen` opens it from outside (arriving at it from a link).
 */
export function CollapsibleSection({
  title,
  storeKey,
  forceOpen,
  children,
}: {
  title: string
  storeKey: string
  forceOpen?: boolean
  children: ReactNode
}) {
  const { colors } = useTheme()
  const key = `section:${storeKey}`
  const [open, setOpen] = useState<boolean>(() => !!forceOpen || readPref(key, true))
  // opened from outside only on the change; a later tap may still fold it
  const [wasForced, setWasForced] = useState(forceOpen)
  if (forceOpen !== wasForced) {
    setWasForced(forceOpen)
    if (forceOpen && !open) {
      setOpen(true)
      writePref(key, true)
    }
  }
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: withSpring(open ? '0deg' : '90deg', spring.snap) }] }), [open])

  return (
    <Animated.View
      layout={LinearTransition.springify().stiffness(spring.glide.stiffness).damping(spring.glide.damping)}
      style={styles.root}
    >
      <Touchable
        borderless
        onPress={() => {
          haptic.light()
          const next = !open
          setOpen(next)
          writePref(key, next)
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={title}
        style={styles.header}
      >
        <Text variant="overline" tone="muted" style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <Animated.View style={chevron}>
          <ChevronDown size={18} color={colors.muted} strokeWidth={2.2} />
        </Animated.View>
      </Touchable>
      {open ? (
        <Animated.View entering={FadeIn.duration(180)} style={styles.body}>
          {children}
        </Animated.View>
      ) : null}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    paddingHorizontal: space.xs,
    marginTop: space.sm,
  },
  title: { flex: 1, letterSpacing: 0.5 },
  body: { gap: space.md },
})
