import { Plus } from 'lucide-react-native'
import { useEffect, useRef, useState } from 'react'
import { I18nManager, ScrollView, StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { haptic } from '../lib/haptics'
import { useTheme } from '../theme/ThemeProvider'
import { space, spring } from '../theme/tokens'
import { Touchable } from './Pressable'
import { Text } from './Text'

export interface TabItem<T extends string> {
  value: T
  label: string
  /** a quiet number after the label (how many are in it) */
  count?: number
}

const HEIGHT = 48
const INDICATOR = 3

/**
 * Material tabs: one row of labels that scrolls sideways, the chosen one
 * underlined by an indicator that slides to it on the SNAP spring. A long
 * press can open what the tab itself offers (rename, delete), and a trailing
 * "+" adds one. Sits under the app bar, so it stays put while the content
 * scrolls.
 */
export function Tabs<T extends string>({
  tabs,
  selected,
  onSelect,
  onLongPress,
  onAdd,
  addLabel = 'הוספה',
}: {
  tabs: TabItem<T>[]
  selected: T
  onSelect: (value: T) => void
  /** a long press on a tab; return nothing for tabs that offer nothing */
  onLongPress?: (value: T) => void
  /** shows a "+" at the end of the row */
  onAdd?: () => void
  addLabel?: string
}) {
  const { colors } = useTheme()
  // where each tab sits in the row (onLayout: physical left and width), and
  // how wide the row is - the indicator is placed from the row's start edge
  const [frames, setFrames] = useState<Record<string, { x: number; width: number }>>({})
  const [rowWidth, setRowWidth] = useState(0)
  const frame = frames[selected]
  const fromStart = frame ? (I18nManager.isRTL ? rowWidth - frame.x - frame.width : frame.x) : 0
  const offset = useSharedValue(fromStart)
  const width = useSharedValue(frame?.width ?? 0)
  // hidden until it has a place, so it never slides in from the edge
  const shown = useSharedValue(0)
  const placed = useRef(false)

  useEffect(() => {
    if (!frame || rowWidth === 0) return
    if (!placed.current) {
      placed.current = true
      offset.value = fromStart
      width.value = frame.width
      shown.value = 1
      return
    }
    offset.value = withSpring(fromStart, spring.snap)
    width.value = withSpring(frame.width, spring.snap)
  }, [frame, fromStart, rowWidth, offset, width, shown])

  // anchored at the start edge, then moved along the row (a translation is
  // never mirrored, so it carries the direction itself - as ModeSwitch does)
  const direction = I18nManager.isRTL ? -1 : 1
  const indicator = useAnimatedStyle(() => ({
    opacity: shown.value,
    width: width.value,
    transform: [{ translateX: direction * offset.value }],
  }))

  return (
    <View style={[styles.root, { borderBottomColor: colors.outline }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.row} onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}>
          {tabs.map((t) => {
            const on = t.value === selected
            return (
              <Touchable
                key={t.value}
                feedback="ripple"
                onPress={() => {
                  if (on) return
                  haptic.light()
                  onSelect(t.value)
                }}
                onLongPress={onLongPress ? () => onLongPress(t.value) : undefined}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={t.count ? `${t.label}, ${t.count}` : t.label}
                onLayout={(e) => {
                  const { x: left, width: w } = e.nativeEvent.layout
                  setFrames((f) => (f[t.value]?.x === left && f[t.value]?.width === w ? f : { ...f, [t.value]: { x: left, width: w } }))
                }}
                style={styles.tab}
              >
                <Text variant="label" style={{ color: on ? colors.onSurface : colors.onSurfaceVariant }}>
                  {t.label}
                </Text>
                {t.count ? (
                  <Text variant="caption" tone="muted">
                    {t.count}
                  </Text>
                ) : null}
              </Touchable>
            )
          })}
          {onAdd && (
            <Touchable borderless onPress={onAdd} accessibilityRole="button" accessibilityLabel={addLabel} style={styles.add}>
              <Plus size={20} color={colors.onSurfaceVariant} strokeWidth={2.2} />
            </Touchable>
          )}
          <Animated.View pointerEvents="none" style={[styles.indicator, { backgroundColor: colors.brand }, indicator]} />
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { borderBottomWidth: StyleSheet.hairlineWidth },
  content: { paddingHorizontal: space.sm },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  tab: {
    height: HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.md,
  },
  add: { width: HEIGHT, height: HEIGHT, alignItems: 'center', justifyContent: 'center' },
  indicator: { position: 'absolute', bottom: 0, start: 0, height: INDICATOR, borderTopLeftRadius: INDICATOR, borderTopRightRadius: INDICATOR },
})
