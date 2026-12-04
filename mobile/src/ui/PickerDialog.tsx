import { X } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Modal, Pressable, StyleSheet, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { useTheme } from '../theme/ThemeProvider'
import { radius, space } from '../theme/tokens'
import { IconButton } from './IconButton'
import { Text } from './Text'

/**
 * A picker (a date, a time) in a window in the middle of the screen: over a
 * sheet it opens above it rather than as a second sheet stacked on the
 * first. The scrim, ✕ and Android back all close it without a change.
 */
export function PickerDialog({
  visible,
  onClose,
  title,
  children,
}: {
  visible: boolean
  onClose: () => void
  title: string
  children: ReactNode
}) {
  const { colors } = useTheme()
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {/* a Modal is a native root of its own: gestures (a month fling) need their own handler root */}
      <GestureHandlerRootView style={styles.root}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} onPress={onClose} accessibilityLabel="סגירה" />
        <View style={[styles.card, { backgroundColor: colors.background, borderColor: colors.outline }]}>
          <View style={styles.header}>
            <Text variant="title" accessibilityRole="header" numberOfLines={1} style={styles.title}>
              {title}
            </Text>
            <IconButton icon={X} label="סגירה" tonal onPress={onClose} />
          </View>
          {children}
        </View>
      </GestureHandlerRootView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: radius.sheet,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    gap: space.md,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { flex: 1 },
})
