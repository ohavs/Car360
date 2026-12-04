import type { LucideIcon } from 'lucide-react-native'
import { I18nManager, StyleSheet, View } from 'react-native'
import { useEffect, useState } from 'react'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../theme/ThemeProvider'
import { radius, spring } from '../theme/tokens'
import { NAV_HEIGHT, NAV_MARGIN, navHidden } from './chrome'
import { Touchable } from './Pressable'
import { Text } from './Text'
import { fixed } from '../theme/fixed'

export interface NavItem {
  key: string
  label: string
  icon: LucideIcon
  /** a number shows a count, true a dot */
  badge?: number | boolean
}

const LENS_INSET = 6

/** #rrggbb at an opacity (palette colours are plain hex) */
function translucent(hex: string, alpha: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex
  return hex + Math.round(alpha * 255).toString(16).padStart(2, '0')
}

/**
 * The floating navigation pill (as in noted and HEB-CALENDAR): detached from
 * the bottom edge, the content scrolls underneath it, and it folds away while
 * scrolling down (see chrome.ts).
 *
 * The active tab sits in a lens that travels between tabs on SNAP and
 * stretches while it is far from where it is going, then gathers itself as it
 * lands - a drop, not a sliding rectangle. Switching tabs is navigation, so it
 * is silent (no haptic).
 */
export function NavigationBar({
  items,
  activeKey,
  onSelect,
}: {
  items: NavItem[]
  activeKey: string
  onSelect: (key: string) => void
}) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const [width, setWidth] = useState(0)
  const index = Math.max(0, items.findIndex((i) => i.key === activeKey))
  const slot = width / Math.max(1, items.length)
  const x = useSharedValue(0)
  const target = useSharedValue(0)
  const placed = useSharedValue(false)

  useEffect(() => {
    if (slot <= 0) return
    // the lens is anchored at the start edge (the right, in Hebrew); transforms
    // are physical, so in RTL it travels towards the left: a negative offset
    const to = (I18nManager.isRTL ? -1 : 1) * index * slot
    target.value = to
    if (!placed.value) {
      x.value = to
      placed.value = true
      return
    }
    x.value = withSpring(to, spring.snap)
  }, [slot, index, x, target, placed])

  const lens = useAnimatedStyle(() => {
    // stretched by how far it still has to go, so it gathers as it lands
    const far = slot > 0 ? Math.min(1, Math.abs(target.value - x.value) / slot) : 0
    return {
      opacity: placed.value ? 1 : 0,
      width: Math.max(0, slot - LENS_INSET * 2),
      transform: [{ translateX: x.value }, { scaleX: 1 + far * 0.28 }, { scaleY: 1 - far * 0.1 }],
    }
  })

  // folding away: down past the bottom edge
  const fold = useAnimatedStyle(() => ({
    transform: [{ translateY: navHidden.value * (NAV_HEIGHT + NAV_MARGIN + insets.bottom + 8) }],
  }))

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.host, { bottom: insets.bottom + NAV_MARGIN }, fold]}
    >
      <View
        accessibilityRole="tablist"
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={[
          styles.bar,
          {
            // translucent, so the content scrolling underneath shows through
            backgroundColor: translucent(colors.surface, 0.94),
            borderColor: colors.outline,
          },
        ]}
      >
        <Animated.View pointerEvents="none" style={[styles.lens, { backgroundColor: colors.primary }, lens]} />
        {items.map((item) => (
          <Destination key={item.key} item={item} active={item.key === activeKey} onPress={() => onSelect(item.key)} />
        ))}
      </View>
    </Animated.View>
  )
}

function Destination({ item, active, onPress }: { item: NavItem; active: boolean; onPress: () => void }) {
  const { colors } = useTheme()
  const Icon = item.icon
  const count = typeof item.badge === 'number' ? item.badge : 0
  const tint = active ? colors.onPrimary : colors.onSurfaceVariant
  return (
    <Touchable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={count ? `${item.label}, ${count}` : item.label}
      style={styles.item}
    >
      <View>
        <Icon size={22} color={tint} strokeWidth={active ? 2.3 : 1.8} />
        {item.badge ? (
          <View style={[count ? styles.count : styles.dot, { backgroundColor: colors.danger, borderColor: colors.surface }]}>
            {count ? (
              <Text variant="overline" style={{ color: colors.onDanger }}>
                {count > 9 ? '9+' : count}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
      <Text variant="overline" style={[{ color: tint }, active && styles.activeLabel]}>
        {item.label}
      </Text>
    </Touchable>
  )
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    start: NAV_MARGIN,
    end: NAV_MARGIN,
  },
  bar: {
    flexDirection: 'row',
    height: NAV_HEIGHT,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    // a floating thing casts a shadow; the content below stays readable
    elevation: 10,
    shadowColor: fixed.shadow,
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  lens: {
    position: 'absolute',
    start: LENS_INSET,
    top: LENS_INSET,
    bottom: LENS_INSET,
    borderRadius: radius.full,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  activeLabel: {
    fontWeight: '800',
  },
  dot: {
    position: 'absolute',
    top: -2,
    end: -4,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
  },
  count: {
    position: 'absolute',
    top: -6,
    end: -10,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
