import { useNavigation } from 'expo-router'
import { Pencil, Trash2 } from 'lucide-react-native'
import { useCallback, useState, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { useGarage } from '../../data/CarsProvider'
import { space } from '../../theme/tokens'
import { Button, ConfirmDialog, FormReadOnly, IconButton, Sheet, Text, useSnackbar } from '../../ui'

/**
 * An editor route shown as a full-height sheet over the screen it was opened
 * from (the route is a transparent modal - see app/_layout).
 *
 * Swipe down, the scrim, ✕ and Android back all close it through the sheet's
 * one exit gate, which asks first only when something would be lost. The
 * route is popped only after the sheet has finished gliding away, so the
 * screen behind never jumps. Save and delete close it directly: there is
 * nothing to lose.
 */
export function useSheetRoute() {
  const navigation = useNavigation()
  const [visible, setVisible] = useState(true)
  const close = useCallback(() => setVisible(false), [])
  const onDismissed = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack()
  }, [navigation])
  return { visible, close, onDismissed }
}

/**
 * The same, for an editor opened from a screen's own state (not a route):
 * `onClosed` runs once the sheet has glided away, so the caller unmounts it
 * only then.
 */
export function useLocalSheet(onClosed: () => void) {
  const [visible, setVisible] = useState(true)
  const close = useCallback(() => setVisible(false), [])
  return { visible, close, onDismissed: onClosed }
}

/**
 * A record that exists opens to be looked at; the pencil turns editing on.
 * A new one is edited from the start.
 */
export function useEditMode(isNew: boolean) {
  const [editing, setEditing] = useState(isNew)
  return { editing, edit: useCallback(() => setEditing(true), []) }
}

export type SheetControl = ReturnType<typeof useSheetRoute>

export function FormSheet({
  title,
  subtitle,
  dirty,
  saving,
  saveLabel,
  onSave,
  saveHint,
  onDelete,
  deleteTitle,
  deleteMessage,
  route,
  size = 'full',
  mode,
  carId,
  children,
}: {
  title: string
  subtitle?: string
  dirty: boolean
  saving: boolean
  /** says what will happen: "שמירת טיפול · 10.7 · 927 ₪" */
  saveLabel: string
  onSave: () => void
  /** what is still missing, under the button */
  saveHint?: string | null
  onDelete?: () => void
  deleteTitle?: string
  deleteMessage?: string
  route: SheetControl
  /** from useEditMode; without it the sheet is always editing */
  mode?: ReturnType<typeof useEditMode>
  /** auto: as tall as the content, for a short editor (an odometer reading) */
  size?: 'auto' | 'full'
  /** the car the record belongs to: on a car shared view-only the sheet only shows */
  carId?: string
  children: ReactNode
}) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const { canEdit } = useGarage()
  const locked = carId !== undefined && !canEdit(carId)
  const editing = !locked && (mode?.editing ?? true)

  return (
    <Sheet
      visible={route.visible}
      size={size}
      title={title}
      subtitle={subtitle}
      dirty={editing && dirty && !saving}
      onClose={route.close}
      onDismissed={route.onDismissed}
      headerActions={
        locked ? undefined : !editing && mode ? (
          <IconButton icon={Pencil} label="עריכה" tonal onPress={mode.edit} />
        ) : onDelete ? (
          <IconButton icon={Trash2} label="מחיקה" danger onPress={() => setConfirmDelete(true)} />
        ) : undefined
      }
      footer={
        editing ? (
          <View style={styles.footer}>
            <Button label={saveLabel} variant="filled" size="large" loading={saving} onPress={onSave} style={styles.save} />
            {saveHint ? (
              <Text variant="caption" tone="danger" align="center">
                {saveHint}
              </Text>
            ) : null}
          </View>
        ) : locked ? (
          <Text variant="caption" tone="muted" align="center">
            הרכב משותף איתך לצפייה בלבד
          </Text>
        ) : undefined
      }
    >
      <FormReadOnly.Provider value={!editing}>{children}</FormReadOnly.Provider>
      {onDelete && !locked && (
        <ConfirmDialog
          visible={confirmDelete}
          title={deleteTitle ?? 'למחוק?'}
          message={deleteMessage ?? 'אי אפשר לשחזר אחרי המחיקה.'}
          confirmLabel="מחיקה"
          destructive
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false)
            onDelete()
          }}
        />
      )}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  footer: { gap: space.xs },
  save: { alignSelf: 'stretch' },
})

/** Runs a save, reporting failure in a snackbar with "retry". */
export function useSaver() {
  const snack = useSnackbar()
  const [saving, setSaving] = useState(false)
  const run = async (work: () => Promise<void>, failure = 'השמירה נכשלה') => {
    if (saving) return
    setSaving(true)
    try {
      await work()
    } catch {
      snack(`${failure} — בדקו את החיבור ונסו שוב`, {
        tone: 'error',
        action: { label: 'נסו שוב', onPress: () => void run(work, failure) },
      })
    } finally {
      setSaving(false)
    }
  }
  return { saving, run }
}
