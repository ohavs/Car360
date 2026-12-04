import type { LucideIcon } from 'lucide-react-native'
import { Children, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import type { Colors } from '../theme/palettes'
import { useTheme } from '../theme/ThemeProvider'
import { badge, icon, radius, space } from '../theme/tokens'
import { Touchable } from './Pressable'
import { Text } from './Text'

/**
 * Destinations as a grid of tiles, three to a row. A tile can answer its
 * question before it is opened ("לפני 5 חודשים", "עד 3.2"), so most of the
 * time it doesn't need to be.
 */
export function TileGrid({ children, columns = 3 }: { children: ReactNode; columns?: number }) {
  const tiles = Children.toArray(children)
  const rows: ReactNode[][] = []
  for (let i = 0; i < tiles.length; i += columns) rows.push(tiles.slice(i, i + columns))
  return (
    <View style={styles.grid}>
      {rows.map((row, r) => (
        <View key={r} style={styles.row}>
          {row.map((tile, i) => (
            <View key={i} style={styles.cell}>
              {tile}
            </View>
          ))}
          {/* a short last row keeps the tiles the same width */}
          {Array.from({ length: columns - row.length }, (_, i) => (
            <View key={`gap${i}`} style={styles.cell} />
          ))}
        </View>
      ))}
    </View>
  )
}

export function NavTile({
  icon: Icon,
  label,
  detail,
  tone = 'muted',
  onPress,
}: {
  icon: LucideIcon
  label: string
  /** a live answer under the label */
  detail?: string
  /** the detail's colour, when it says something needs attention */
  tone?: keyof Colors
  onPress: () => void
}) {
  const { colors } = useTheme()
  // a tile that warns carries the warning on its badge too
  const tint = tone === 'danger' ? colors.dangerContainer : tone === 'warning' ? colors.warningContainer : colors.surfaceContainer
  const ink = tone === 'danger' ? colors.danger : tone === 'warning' ? colors.warning : colors.onSurface
  return (
    <Touchable
      large
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.outline }]}
    >
      <View style={[styles.badge, { backgroundColor: tint }]}>
        <Icon size={icon.md} color={ink} strokeWidth={2} />
      </View>
      <View style={styles.text}>
        <Text variant="label" numberOfLines={1} style={styles.center}>
          {label}
        </Text>
        {detail ? (
          <Text variant="caption" tone={tone} numberOfLines={1} style={styles.center}>
            {detail}
          </Text>
        ) : null}
      </View>
    </Touchable>
  )
}

const styles = StyleSheet.create({
  grid: { gap: space.sm },
  row: { flexDirection: 'row', gap: space.sm },
  cell: { flex: 1 },
  // as tall as what it holds: badge, label, one line of detail
  tile: {
    flex: 1,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: space.md,
    paddingHorizontal: space.sm,
    alignItems: 'center',
    gap: space.sm,
  },
  badge: {
    width: badge.md,
    height: badge.md,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { alignSelf: 'stretch', alignItems: 'center', gap: 1 },
  center: { textAlign: 'center' },
})
