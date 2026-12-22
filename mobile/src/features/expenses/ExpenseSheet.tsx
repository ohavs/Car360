import { useState } from 'react'
import type { Car, ExpenseCategory, ExpenseRecord } from '@shared/types'
import { agoLabel, formatDate, formatNumber, newId, todayISO } from '@shared/utils'
import { deleteRecord, recordOdometer, saveRecord } from '../../data/mutations'
import { isDirty } from '../../lib/dirty'
import { DateField, FieldGroup, InputRow, NumberCell, PairRow, Text, TileStrip, useSnackbar } from '../../ui'
import { FormSheet, useEditMode, useLocalSheet, useSaver } from '../forms/FormSheet'

export const EXPENSE_CATEGORIES: ExpenseCategory[] = ['דלק', 'חניה', 'כביש אגרה', 'דוח', 'שטיפה', 'אחר']

/** "דלק" reads "טעינה" for an electric car, in kWh instead of litres. */
export const isElectric = (car: Car) => /חשמל/.test(car.fuelType ?? '')
export const categoryLabel = (c: ExpenseCategory, car: Car) => (c === 'דלק' && isElectric(car) ? 'טעינה' : c)

/**
 * Add or edit a running cost: fuel/charging, parking, tolls, fines, washes.
 * The kind as tiles, then one box: how much, when, and the odometer.
 */
export function ExpenseSheet({ car, expense, onClose }: { car: Car; expense?: ExpenseRecord; onClose: () => void }) {
  const snack = useSnackbar()
  const sheet = useLocalSheet(onClose)
  const mode = useEditMode(!expense)
  const electric = isElectric(car)
  const [start] = useState<ExpenseRecord>(
    () => expense ?? { id: newId(), carId: car.id, category: 'דלק', date: todayISO(), amount: 0, createdAt: 0, updatedAt: 0 },
  )
  const [draft, setDraft] = useState(start)
  const [error, setError] = useState<string | null>(null)
  const { saving, run } = useSaver()
  const dirty = isDirty(draft, start)
  const set = (patch: Partial<ExpenseRecord>) => setDraft((d) => ({ ...d, ...patch }))
  const fuel = draft.category === 'דלק'

  const save = () => {
    if (!draft.amount || draft.amount <= 0) return setError('כמה זה עלה?')
    void run(async () => {
      const now = Date.now()
      const rec: ExpenseRecord = {
        ...draft,
        quantity: fuel ? draft.quantity : undefined,
        note: draft.note?.trim() || undefined,
        createdAt: draft.createdAt || now,
        updatedAt: now,
      }
      await saveRecord('expenses', rec)
      await recordOdometer(car, rec.odometer, rec.date)
      snack(expense ? 'ההוצאה עודכנה' : 'ההוצאה נשמרה', { tone: 'success' })
      sheet.close()
    })
  }

  const remove = () =>
    void run(async () => {
      await deleteRecord('expenses', start)
      snack('ההוצאה נמחקה', { tone: 'info' })
      sheet.close()
    }, 'המחיקה נכשלה')

  const amount = (
    <NumberCell
      label="סכום"
      suffix="₪"
      decimal
      value={draft.amount || undefined}
      onChangeValue={(v) => {
        set({ amount: v ?? 0 })
        setError(null)
      }}
    />
  )
  const what = categoryLabel(draft.category, car)
  const saveLabel = [expense ? `שמירת ${what}` : `הוספת ${what}`, draft.amount ? `${formatNumber(draft.amount)} ₪` : null]
    .filter(Boolean)
    .join(' · ')

  return (
    <FormSheet
      route={sheet}
      mode={mode}
      carId={car.id}
      title={expense ? (mode.editing ? 'עריכת הוצאה' : 'הוצאה') : 'הוצאה חדשה'}
      dirty={dirty}
      saving={saving}
      saveLabel={saveLabel}
      saveHint={error}
      onSave={save}
      onDelete={expense ? remove : undefined}
      deleteTitle="למחוק את ההוצאה?"
      deleteMessage={`ההוצאה "${categoryLabel(start.category, car)}" מ-${formatDate(start.date)} תימחק. אי אפשר לשחזר.`}
    >
      <TileStrip
        tiles={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: categoryLabel(c, car) }))}
        selected={draft.category}
        onSelect={(category) => set({ category })}
      />
      <FieldGroup>
        {fuel ? (
          <PairRow>
            {amount}
            <NumberCell
              label={electric ? 'כמות' : 'ליטרים'}
              suffix={electric ? 'קוט״ש' : 'ל׳'}
              decimal
              value={draft.quantity}
              onChangeValue={(quantity) => set({ quantity })}
            />
          </PairRow>
        ) : (
          amount
        )}
        <DateField
          variant="row"
          label="תאריך"
          value={draft.date}
          detail={agoLabel(draft.date)}
          onChange={(date) => set({ date: date || todayISO() })}
          max={todayISO()}
          clearable={false}
        />
        <NumberCell
          label="קילומטראז׳"
          suffix="ק״מ"
          value={draft.odometer}
          onChangeValue={(odometer) => set({ odometer })}
          placeholder={car.odometer ? formatNumber(car.odometer) : undefined}
        />
      </FieldGroup>
      <FieldGroup>
        <InputRow label="הערה" value={draft.note ?? ''} onChangeText={(note) => set({ note })} placeholder="תחנה, חניון, מספר דוח" />
      </FieldGroup>
    </FormSheet>
  )
}

/** A quick new odometer reading: one large number. */
export function OdometerSheet({ car, onClose }: { car: Car; onClose: () => void }) {
  const snack = useSnackbar()
  const sheet = useLocalSheet(onClose)
  const [km, setKm] = useState<number | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const { saving, run } = useSaver()

  const save = () => {
    if (!km) return setError('כמה מראה מד האוץ?')
    if (car.odometer && km < car.odometer) return setError(`נמוך מהקריאה האחרונה (${formatNumber(car.odometer)})`)
    void run(async () => {
      await recordOdometer(car, km, todayISO())
      snack('הקילומטראז׳ עודכן', { tone: 'success' })
      sheet.close()
    })
  }

  return (
    <FormSheet
      route={sheet}
      carId={car.id}
      size="auto"
      title="עדכון קילומטראז׳"
      dirty={km !== undefined}
      saving={saving}
      saveLabel={km ? `שמירת ${formatNumber(km)} ק״מ` : 'שמירה'}
      saveHint={error}
      onSave={save}
    >
      <FieldGroup>
        <NumberCell
          label="מה מראה מד האוץ?"
          suffix="ק״מ"
          value={km}
          onChangeValue={(v) => {
            setKm(v)
            setError(null)
          }}
          placeholder={car.odometer ? formatNumber(car.odometer) : undefined}
        />
      </FieldGroup>
      {car.odometer && car.odometerAt ? (
        <Text variant="caption" tone="muted">
          {`אחרון: ${formatNumber(car.odometer)} ק״מ · ${formatDate(car.odometerAt)} (${agoLabel(car.odometerAt)})`}
        </Text>
      ) : null}
    </FormSheet>
  )
}
