import { CalendarPlus, CheckCircle2, RotateCcw } from 'lucide-react-native'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { carDisplayName } from '@shared/reminders'
import type { Car, CustomReminder } from '@shared/types'
import { daysUntil, formatDate, newId, todayISO } from '@shared/utils'
import { useGarage } from '../../data/CarsProvider'
import { deleteRecord, saveRecord } from '../../data/mutations'
import { addToCalendar } from '../../lib/calendar'
import { useTheme } from '../../theme/ThemeProvider'
import { radius, space } from '../../theme/tokens'
import { Button, DateField, FieldGroup, Text, TileStrip, TimeField, TitleInput, useSnackbar } from '../../ui'
import { FormSheet, useEditMode, useLocalSheet, useSaver } from '../forms/FormSheet'
import { isDirty } from '../../lib/dirty'

const SUGGESTIONS = ['חידוש רישיון נהיגה', 'בדיקת לחץ אוויר', 'החלפת מגבים', 'תשלום אגרה'].map((s) => ({ value: s, label: s }))

function dueDetail(iso: string): string {
  const days = daysUntil(iso)
  if (days === 0) return 'היום'
  if (days === 1) return 'מחר'
  if (days < 0) return `עבר לפני ${-days} ימים`
  if (days < 45) return `בעוד ${days} ימים`
  return `בעוד ${Math.round(days / 30.4)} חודשים`
}

/** Add or edit a reminder of the user's own: what, which car, when. */
export function ReminderSheet({
  cars: allCars,
  defaultCarId,
  reminder,
  onClose,
}: {
  cars: Car[]
  defaultCarId?: string
  /** undefined: a new reminder */
  reminder?: CustomReminder
  onClose: () => void
}) {
  const snack = useSnackbar()
  const sheet = useLocalSheet(onClose)
  const mode = useEditMode(!reminder)
  const { colors } = useTheme()
  const { canEdit } = useGarage()
  // a car shared view-only takes no reminders; one already on it only shows
  const locked = reminder ? !canEdit(reminder.carId) : false
  const cars = allCars.filter((c) => canEdit(c.id) || c.id === reminder?.carId)
  // "סימון כבוצע" opens a when-was-it-done picker in place
  const [marking, setMarking] = useState(false)
  const [doneAt, setDoneAt] = useState(todayISO())
  const [start] = useState<CustomReminder>(
    () =>
      reminder ?? {
        id: newId(),
        carId: (defaultCarId && canEdit(defaultCarId) ? defaultCarId : cars[0]?.id) ?? '',
        title: '',
        dueDate: todayISO(),
        done: false,
        createdAt: 0,
        updatedAt: 0,
      },
  )
  const [draft, setDraft] = useState(start)
  const [error, setError] = useState<string | null>(null)
  const { saving, run } = useSaver()
  const dirty = isDirty(draft, start)
  const set = (patch: Partial<CustomReminder>) => setDraft((d) => ({ ...d, ...patch }))

  const setTitle = (title: string) => {
    set({ title })
    setError(null)
  }

  const save = () => {
    if (!draft.title.trim()) return setError('על מה להזכיר?')
    void run(async () => {
      const now = Date.now()
      await saveRecord('reminders', {
        ...draft,
        title: draft.title.trim(),
        time: draft.time || undefined,
        createdAt: draft.createdAt || now,
        updatedAt: now,
      })
      // moved to another car: it now lives under that car, drop the old copy
      if (reminder && reminder.carId !== draft.carId) await deleteRecord('reminders', reminder)
      snack(reminder ? 'התזכורת עודכנה' : 'התזכורת נוספה', { tone: 'success' })
      sheet.close()
    })
  }

  const setDone = (done: boolean) => {
    if (!reminder) return
    void run(async () => {
      await saveRecord('reminders', { ...reminder, done, doneAt: done ? doneAt : undefined, updatedAt: Date.now() })
      snack(done ? `"${reminder.title}" סומן כבוצע · ${formatDate(doneAt)}` : 'הסימון בוטל — התזכורת חזרה לרשימה', {
        tone: 'success',
      })
      sheet.close()
    }, 'העדכון נכשל')
  }

  const remove = () =>
    void run(async () => {
      await deleteRecord('reminders', start)
      snack('התזכורת נמחקה', { tone: 'info' })
      sheet.close()
    }, 'המחיקה נכשלה')

  const when = [formatDate(draft.dueDate), draft.time].filter(Boolean).join(' ')
  const saveLabel = `${reminder ? 'שמירת התזכורת' : 'הוספת תזכורת'} · ${when}`

  return (
    <FormSheet
      route={sheet}
      mode={mode}
      carId={reminder?.carId}
      size="auto"
      title={reminder?.done ? 'תזכורת שבוצעה' : reminder ? (mode.editing ? 'עריכת תזכורת' : 'תזכורת') : 'תזכורת חדשה'}
      subtitle={cars.length > 1 ? undefined : cars[0] ? carDisplayName(cars[0]) : undefined}
      dirty={dirty}
      saving={saving}
      saveLabel={saveLabel}
      saveHint={error}
      onSave={save}
      onDelete={reminder ? remove : undefined}
      deleteTitle="למחוק את התזכורת?"
      deleteMessage={`התזכורת "${start.title}" תימחק. אי אפשר לשחזר.`}
    >
      {locked ? null : reminder?.done ? (
        <View style={[styles.doneBox, { backgroundColor: colors.successContainer }]}>
          <CheckCircle2 size={22} color={colors.success} strokeWidth={2.2} />
          <Text variant="bodyStrong" tone="success" style={styles.flex}>
            בוצע{reminder.doneAt ? ` ב-${formatDate(reminder.doneAt)}` : ''}
          </Text>
          <Button label="ביטול הסימון" icon={RotateCcw} variant="text" onPress={() => setDone(false)} />
        </View>
      ) : reminder && !marking ? (
        <View style={styles.footer}>
          <Button label="סימון כבוצע" icon={CheckCircle2} variant="tonal" onPress={() => setMarking(true)} style={styles.flex} />
          <Button
            label="ליומן"
            icon={CalendarPlus}
            variant="outlined"
            onPress={() =>
              void addToCalendar({ title: reminder.title, date: reminder.dueDate }).catch(() =>
                snack('פתיחת היומן נכשלה — נסו שוב', { tone: 'error' }),
              )
            }
          />
        </View>
      ) : reminder && marking ? (
        <View style={[styles.doneBox, styles.doneColumn, { backgroundColor: colors.surfaceContainer }]}>
          <DateField label="מתי זה בוצע?" value={doneAt} onChange={(v) => setDoneAt(v || todayISO())} max={todayISO()} clearable={false} />
          <View style={styles.footer}>
            <Button label="ביטול" variant="text" onPress={() => setMarking(false)} />
            <Button label="בוצע" icon={CheckCircle2} onPress={() => setDone(true)} loading={saving} style={styles.flex} />
          </View>
        </View>
      ) : null}
      <TitleInput value={draft.title} onChangeText={setTitle} placeholder="על מה להזכיר?" error={error} />
      {!reminder && <TileStrip tiles={SUGGESTIONS} selected={draft.title} onSelect={setTitle} />}
      {cars.length > 1 && (
        <TileStrip tiles={cars.map((c) => ({ value: c.id, label: carDisplayName(c) }))} selected={draft.carId} onSelect={(carId) => set({ carId })} />
      )}
      <FieldGroup>
        <DateField
          variant="row"
          label="תאריך"
          value={draft.dueDate}
          detail={dueDetail(draft.dueDate)}
          onChange={(dueDate) => set({ dueDate: dueDate || todayISO() })}
          clearable={false}
        />
        <TimeField variant="row" label="שעה" placeholder="בלי שעה" value={draft.time ?? ''} onChange={(time) => set({ time: time || undefined })} />
      </FieldGroup>
    </FormSheet>
  )
}

const styles = StyleSheet.create({
  footer: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  flex: { flex: 1 },
  doneBox: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.card, padding: space.md },
  doneColumn: { flexDirection: 'column', alignItems: 'stretch', gap: space.md },
})
