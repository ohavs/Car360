import type { LucideIcon } from 'lucide-react-native'
import { Children, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import type { Colors } from '../theme/palettes'
import { useTheme } from '../theme/ThemeProvider'
import { icon, radius, space } from '../theme/tokens'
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
  return (
    <Touchable
      large
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.outline }]}
    >
      <Icon size={icon.lg} color={colors.onSurface} strokeWidth={1.9} />
      <View style={styles.text}>
        <Text variant="label" numberOfLines={1}>
          {label}
        </Text>
        {detail ? (
          <Text variant="caption" tone={tone} numberOfLines={2}>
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
  tile: {
    flex: 1,
    minHeight: 96,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
    justifyContent: 'space-between',
    gap: space.sm,
  },
  text: { gap: 2 },
})
