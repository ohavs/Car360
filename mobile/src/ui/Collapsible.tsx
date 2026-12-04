import { ChevronDown } from 'lucide-react-native'
import { useEffect, useState, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { haptic } from '../lib/haptics'
import { readPref, writePref } from '../lib/storage'
import { useTheme } from '../theme/ThemeProvider'
import { motion, space } from '../theme/tokens'
import { Touchable } from './Pressable'
import { Text } from './Text'

/** an even ease, no overshoot: a section opening is a drawer, not a ball */
const FOLD = { duration: motion.standard, easing: Easing.bezier(0.2, 0, 0, 1) }

/**
 * A titled section that folds away. Whether it is open is remembered on the
 * device under `storeKey`, so the screen comes back the way it was left.
 * `forceOpen` opens it from outside (arriving at it from a link).
 *
 * The body's height is measured and eased between 0 and that height, so the
 * sections under it move down and up with it instead of jumping into place.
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
  // the body is built the first time it opens, and kept after that
  const [built, setBuilt] = useState(open)
  // opened from outside only on the change; a later tap may still fold it
  const [wasForced, setWasForced] = useState(forceOpen)
  if (forceOpen !== wasForced) {
    setWasForced(forceOpen)
    if (forceOpen && !open) {
      setOpen(true)
      setBuilt(true)
      writePref(key, true)
    }
  }

  const progress = useSharedValue(open ? 1 : 0)
  // the body's natural height; -1 until it has been laid out once
  const height = useSharedValue(-1)
  useEffect(() => {
    progress.value = withTiming(open ? 1 : 0, FOLD)
  }, [open, progress])

  const body = useAnimatedStyle(() => {
    // nothing to show until the body has been measured (one frame)
    if (height.value < 0) return { height: 0, opacity: 0 }
    return {
      height: height.value * progress.value,
      opacity: interpolate(progress.value, [0, 0.6, 1], [0, 0.4, 1]),
    }
  })
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${progress.value * -90 + 90}deg` }] }))

  return (
    <View style={styles.root}>
      <Touchable
        borderless
        onPress={() => {
          haptic.light()
          const next = !open
          if (next) setBuilt(true)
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
      <Animated.View style={[styles.clip, body]} pointerEvents={open ? 'auto' : 'none'}>
        {built ? (
          // laid out at its full height whatever the clip shows, so it can be measured
          <View
            style={styles.body}
            onLayout={(e) => {
              height.value = e.nativeEvent.layout.height
            }}
          >
            {children}
          </View>
        ) : null}
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {},
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    paddingHorizontal: space.xs,
    marginTop: space.sm,
  },
  title: { flex: 1, letterSpacing: 0.5 },
  clip: { overflow: 'hidden' },
  // the gap under the header lives inside the clip, so a folded section leaves none
  body: { position: 'absolute', top: 0, left: 0, right: 0, gap: space.md, paddingTop: space.sm },
})
