import { Image } from 'expo-image'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { ScrollView } from 'react-native-gesture-handler'
import { useTheme } from '../theme/ThemeProvider'
import { radius, space } from '../theme/tokens'
import { Touchable } from './Pressable'
import { Text } from './Text'

/**
 * One record in a list (a service, a policy): what it was and what it cost on
 * the first line, when and where on the second, then what is worth seeing
 * without opening it: a status, the receipts, the note as a block. Rows sit
 * in a FieldGroup, which draws the hairlines between them.
 */
export function RecordRow({
  title,
  meta,
  amount,
  chips,
  thumbs,
  onThumb,
  note,
  footer,
  onPress,
  onLongPress,
}: {
  title: string
  meta?: string
  amount?: string
  chips?: ReactNode
  thumbs?: string[]
  onThumb?: (index: number) => void
  note?: string
  footer?: ReactNode
  onPress: () => void
  onLongPress?: () => void
}) {
  const { colors } = useTheme()
  const text = note?.trim()
  return (
    <Touchable feedback="ripple" onPress={onPress} onLongPress={onLongPress} accessibilityRole="button" accessibilityLabel={title} style={styles.row}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text variant="bodyStrong" numberOfLines={2}>
            {title}
          </Text>
          {meta ? (
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {meta}
            </Text>
          ) : null}
        </View>
        {amount ? <Text variant="bodyStrong">{amount}</Text> : null}
      </View>
      {chips ? <View style={styles.chips}>{chips}</View> : null}
      {thumbs && thumbs.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbs}>
          {thumbs.map((uri, i) => (
            <Touchable key={`${i}-${uri.slice(-12)}`} onPress={() => onThumb?.(i)} accessibilityLabel={`תמונה ${i + 1}`} style={styles.thumb}>
              <Image source={uri} style={styles.image} contentFit="cover" recyclingKey={uri} cachePolicy="memory-disk" />
            </Touchable>
          ))}
        </ScrollView>
      ) : null}
      {text ? (
        <View style={[styles.note, { backgroundColor: colors.surfaceContainer }]}>
          <Text variant="caption" tone="onSurfaceVariant" numberOfLines={6}>
            {text}
          </Text>
        </View>
      ) : null}
      {footer}
    </Touchable>
  )
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  flex: { flex: 1, gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  thumbs: { gap: space.sm },
  thumb: { width: 56, height: 56, borderRadius: radius.md, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  note: { borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm },
})
