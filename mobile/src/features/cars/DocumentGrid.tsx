import { Image } from 'expo-image'
import { StyleSheet, View } from 'react-native'
import type { CarDocument } from '@shared/types'
import { formatDate } from '@shared/utils'
import { useTheme } from '../../theme/ThemeProvider'
import { radius, space } from '../../theme/tokens'
import { Text, Touchable } from '../../ui'

/** Two-column grid of document photos with their titles. */
export function DocumentGrid({
  docs,
  onOpen,
  onLongPress,
  showCategory = true,
}: {
  docs: CarDocument[]
  onOpen: (index: number) => void
  /** long-press: edit */
  onLongPress?: (doc: CarDocument) => void
  /** under the title: its category (a mixed grid), or else when it was added */
  showCategory?: boolean
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.grid}>
      {docs.map((d, i) => (
        <Touchable feedback="scale"
          key={d.id}
          onPress={() => onOpen(i)}
          onLongPress={onLongPress ? () => onLongPress(d) : undefined}
          accessibilityLabel={d.title}
          style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.outline }]}
        >
          <Image source={d.thumbUrl ?? d.imageUrl} style={styles.image} contentFit="cover" transition={150} />
          <View style={styles.meta}>
            <Text variant="label" numberOfLines={1}>
              {d.title}
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {showCategory ? d.category || 'ללא קטגוריה' : formatDate(isoDay(d.createdAt))}
            </Text>
          </View>
        </Touchable>
      ))}
    </View>
  )
}

/** a millisecond time as the local yyyy-mm-dd */
function isoDay(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.md,
  },
  tile: {
    width: '47.8%',
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: 130,
  },
  meta: {
    padding: space.md,
    gap: 2,
  },
})
