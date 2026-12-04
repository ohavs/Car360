import {
  BottomSheetBackdrop,
  BottomSheetFooter,
  BottomSheetModal,
  BottomSheetScrollView,
  useBottomSheetSpringConfigs,
  type BottomSheetBackdropProps,
  type BottomSheetFooterProps,
} from '@gorhom/bottom-sheet'
import { X } from 'lucide-react-native'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { BackHandler, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../theme/ThemeProvider'
import { radius, space, spring } from '../theme/tokens'
import { ConfirmDialog } from './Dialog'
import { IconButton } from './IconButton'
import { Text } from './Text'
import { InSheetContext } from './TextField'

/**
 * A modal bottom sheet — for short tasks and choices. Swipe down, the scrim,
 * the ✕ and Android's back gesture all close it; when `dirty`, every one of
 * those asks "leave without saving?" first.
 */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  dirty = false,
  footer,
  contentPanning = true,
  size = 'auto',
  subtitle,
  headerActions,
  onDismissed,
}: {
  visible: boolean
  onClose: () => void
  title?: string
  /** a quiet line under the title (e.g. the car) */
  subtitle?: string
  /** before the ✕ (e.g. delete) */
  headerActions?: ReactNode
  /** after the closing animation has finished, however it was closed */
  onDismissed?: () => void
  children: ReactNode
  dirty?: boolean
  /** pinned under the content (e.g. the save button) */
  footer?: ReactNode
  /** false when the content scrolls on its own (pickers): only the handle drags the sheet */
  contentPanning?: boolean
  /**
   * auto: as tall as its content (choices, short tasks).
   * full: nearly the whole screen, for an editor - the screen behind stays
   * where it was, so after saving you are back exactly where you left off.
   */
  size?: 'auto' | 'full'
}) {
  const ref = useRef<BottomSheetModal>(null)
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const [confirming, setConfirming] = useState(false)
  // a large surface glides in: the same spring as everything else that size
  const animationConfigs = useBottomSheetSpringConfigs({ ...spring.glide, overshootClamping: true })
  // the pinned footer's height, kept clear at the end of the content
  const [footerHeight, setFooterHeight] = useState(0)

  // Only dismiss what was presented: dismiss() on a never-shown modal leaves
  // it stuck in "dismissing", and the next present() is silently dropped
  const presented = useRef(false)
  useEffect(() => {
    if (visible && !presented.current) {
      presented.current = true
      ref.current?.present()
    } else if (!visible && presented.current) {
      presented.current = false
      ref.current?.dismiss()
    }
  }, [visible])

  const requestClose = useCallback(() => {
    if (dirty) setConfirming(true)
    else onClose()
  }, [dirty, onClose])

  // Android back closes the sheet (not the screen behind it)
  useEffect(() => {
    if (!visible) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      requestClose()
      return true
    })
    return () => sub.remove()
  }, [visible, requestClose])

  const backdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={0.55}
        pressBehavior="none"
        onPress={requestClose}
      />
    ),
    [requestClose],
  )

  // the footer (the save button) stays pinned to the bottom - above the
  // keyboard when it is open - instead of scrolling away with the content
  const renderFooter = useCallback(
    (props: BottomSheetFooterProps) => (
      <BottomSheetFooter {...props}>
        <View
          onLayout={(e) => setFooterHeight(e.nativeEvent.layout.height)}
          style={[styles.footer, { backgroundColor: colors.background, paddingBottom: insets.bottom + space.md }]}
        >
          {footer}
        </View>
      </BottomSheetFooter>
    ),
    [footer, colors.background, insets.bottom],
  )

  return (
    <BottomSheetModal
      ref={ref}
      // a picker opened from inside a sheet (date, time) stacks on top of it;
      // the default "switch" minimises the sheet underneath, which closed it
      stackBehavior="push"
      onDismiss={() => {
        const wasOpen = presented.current
        presented.current = false
        if (wasOpen && visible) onClose()
        onDismissed?.()
      }}
      // with unsaved changes a swipe must not throw the work away
      enablePanDownToClose={!dirty}
      enableContentPanningGesture={contentPanning}
      backdropComponent={backdrop}
      footerComponent={footer ? renderFooter : undefined}
      animationConfigs={animationConfigs}
      enableDynamicSizing={size === 'auto'}
      snapPoints={size === 'full' ? ['94%'] : undefined}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
      backgroundStyle={{ backgroundColor: colors.background, borderRadius: radius.sheet }}
      handleIndicatorStyle={{ backgroundColor: colors.muted, width: 36 }}
    >
      <InSheetContext.Provider value>
        <BottomSheetScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.content,
            { paddingBottom: footer ? footerHeight + space.lg : insets.bottom + space.xl },
          ]}
        >
          {title ? (
            <View style={styles.header}>
              <View style={styles.title}>
                <Text variant="title" accessibilityRole="header" numberOfLines={1}>
                  {title}
                </Text>
                {subtitle ? (
                  <Text variant="caption" tone="muted" numberOfLines={1}>
                    {subtitle}
                  </Text>
                ) : null}
              </View>
              {headerActions}
              <IconButton icon={X} label="סגירה" tonal onPress={requestClose} />
            </View>
          ) : null}
          {children}
        </BottomSheetScrollView>
      </InSheetContext.Provider>
      <ConfirmDialog
        visible={confirming}
        title="לצאת בלי לשמור?"
        message="יש שינויים שלא נשמרו. אם תצאו עכשיו הם יאבדו."
        confirmLabel="יציאה בלי לשמור"
        destructive
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false)
          onClose()
        }}
      />
    </BottomSheetModal>
  )
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: space.xl,
    gap: space.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  title: {
    flex: 1,
  },
  footer: {
    paddingHorizontal: space.xl,
    paddingTop: space.sm,
  },
})
