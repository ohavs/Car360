import { useMemo, useState } from 'react'
import { carDisplayName } from '@shared/reminders'
import type { Car, ServiceRecord } from '@shared/types'
import { agoLabel, formatDate, formatNumber, newId, todayISO } from '@shared/utils'
import { deleteImage, removedPhotos, storePhotos } from '../../data/images'
import { useLiveSub } from '../../data/live'
import { deleteRecord, recordOdometer, saveRecord } from '../../data/mutations'
import { isDirty } from '../../lib/dirty'
import {
  DateField,
  EXPIRY_PRESETS,
  FieldGroup,
  GroupBlock,
  InputRow,
  NumberCell,
  PairRow,
  PhotoStrip,
  TileStrip,
  TitleInput,
  useSnackbar,
} from '../../ui'
import { FormSheet, useEditMode, useSaver, useSheetRoute } from '../forms/FormSheet'
import { scanReceipt, type ReceiptFields } from '../scan/smartScan'
import { useSmartFill } from '../scan/useSmartFill'

const RECEIPT_LABELS: Record<keyof ReceiptFields, string> = {
  title: 'מה נעשה',
  garage: 'מוסך',
  date: 'תאריך',
  cost: 'עלות',
  odometer: 'קילומטראז׳',
}

const SUGGESTIONS = ['טיפול תקופתי', 'החלפת שמן', 'צמיגים', 'בלמים', 'מצבר', 'מיזוג', 'פחחות וצבע'].map((s) => ({
  value: s,
  label: s,
}))

/**
 * A service, in one screen's height: the name large, then one box for when,
 * where, km and cost, the receipts as one line, and one box for what comes
 * next. The button at the bottom says what will be saved.
 */
export function ServiceForm({ car, initial, from }: { car: Car; initial?: ServiceRecord; from?: ServiceRecord }) {
  const snack = useSnackbar()
  const route = useSheetRoute()
  const mode = useEditMode(!initial)
  const [start] = useState<ServiceRecord>(
    () =>
      initial ?? {
        id: newId(),
        carId: car.id,
        // "done" on a service reminder: the same service, done today (editable)
        title: from?.title ?? '',
        garage: from?.garage,
        date: todayISO(),
        photos: [],
        createdAt: 0,
        updatedAt: 0,
      },
  )
  const [draft, setDraft] = useState(start)
  const [error, setError] = useState<string | null>(null)
  const dirty = isDirty(draft, start)
  const { saving, run } = useSaver()
  const set = <K extends keyof ServiceRecord>(key: K, value: ServiceRecord[K]) => setDraft((d) => ({ ...d, [key]: value }))
  const setTitle = (title: string) => {
    set('title', title)
    setError(null)
  }

  // garages already used for this car, newest first - one tap instead of typing
  const history = useLiveSub<ServiceRecord>(car.id, 'services')
  const garages = useMemo(() => {
    const seen = new Set<string>()
    for (const s of [...history.items].sort((a, b) => b.date.localeCompare(a.date))) {
      const g = s.garage?.trim()
      if (g) seen.add(g)
    }
    return [...seen].slice(0, 6).map((g) => ({ value: g, label: g }))
  }, [history.items])

  const smart = useSmartFill<ReceiptFields>({
    subject: 'הקבלה',
    read: scanReceipt,
    labels: RECEIPT_LABELS,
    openOnStart: !initial,
    onResult: (f, pages) => {
      setDraft((d) => ({ ...d, ...f, photos: [...d.photos, ...pages] }))
      setError(null)
    },
  })

  const save = () => {
    if (!draft.title.trim() && draft.photos.length === 0) return setError('תנו שם לטיפול או צרפו קבלה')
    void run(async () => {
      const now = Date.now()
      const { photos, thumbs } = await storePhotos(
        draft.photos,
        initial,
        `cars/${car.id}/services`,
        draft.id,
        `cars/${car.id}/services/${draft.id}`,
      )
      await saveRecord('services', {
        ...draft,
        title: draft.title.trim(),
        garage: draft.garage?.trim() || undefined,
        photos,
        thumbs,
        createdAt: draft.createdAt || now,
        updatedAt: now,
      })
      removedPhotos(initial, photos).forEach((u) => void deleteImage(u))
      await recordOdometer(car, draft.odometer, draft.date)
      // the reminder that led here is answered: the old record no longer waits for a next service
      if (from?.nextDueDate) await saveRecord('services', { ...from, nextDueDate: undefined, updatedAt: now })
      snack(initial ? 'הטיפול עודכן' : 'הטיפול נשמר', { tone: 'success' })
      route.close()
    })
  }

  const remove = () =>
    void run(async () => {
      await deleteRecord('services', start)
      snack('הטיפול נמחק', { tone: 'info' })
      route.close()
    }, 'המחיקה נכשלה')

  // the button says what will be saved
  const summary = [formatDate(draft.date), draft.cost != null ? `${formatNumber(draft.cost)} ₪` : null].filter(Boolean).join(' · ')
  const saveLabel = `${initial ? 'שמירת הטיפול' : 'הוספת טיפול'}${summary ? ` · ${summary}` : ''}`

  return (
    <FormSheet
      route={route}
      mode={mode}
      carId={car.id}
      title={initial ? (mode.editing ? 'עריכת טיפול' : 'טיפול') : from ? 'תיעוד טיפול שבוצע' : 'טיפול חדש'}
      subtitle={carDisplayName(car)}
      dirty={dirty}
      saving={saving}
      saveLabel={saveLabel}
      saveHint={error}
      onSave={save}
      onDelete={initial ? remove : undefined}
      deleteTitle="למחוק את הטיפול?"
      deleteMessage={`"${start.title || 'טיפול'}" מ-${formatDate(start.date)} יימחק יחד עם הקבלות שלו. אי אפשר לשחזר.`}
    >
      {smart.status}
      <TitleInput value={draft.title} onChangeText={setTitle} placeholder="מה נעשה?" error={error} />
      {mode.editing && <TileStrip tiles={SUGGESTIONS} selected={draft.title} onSelect={setTitle} />}

      <FieldGroup>
        <DateField
          variant="row"
          label={from ? 'מתי בוצע' : 'תאריך'}
          value={draft.date}
          detail={agoLabel(draft.date)}
          onChange={(v) => set('date', v || todayISO())}
          max={todayISO()}
          clearable={false}
        />
        <InputRow label="מוסך" value={draft.garage ?? ''} onChangeText={(v) => set('garage', v || undefined)} placeholder="שם המוסך" />
        {mode.editing && garages.length > 0 && !garages.some((g) => g.value === draft.garage) ? (
          <GroupBlock>
            <TileStrip tiles={garages} selected={draft.garage} onSelect={(g) => set('garage', g)} bleed={false} />
          </GroupBlock>
        ) : null}
        <PairRow>
          <NumberCell
            label="קילומטראז׳"
            suffix="ק״מ"
            value={draft.odometer}
            onChangeValue={(v) => set('odometer', v)}
            placeholder={car.odometer ? formatNumber(car.odometer) : undefined}
          />
          <NumberCell label="עלות" suffix="₪" decimal value={draft.cost} onChangeValue={(v) => set('cost', v)} />
        </PairRow>
      </FieldGroup>

      <PhotoStrip compact label="קבלות ותמונות" photos={draft.photos} onChange={(p) => set('photos', p)} />
      {smart.sheet}

      <FieldGroup>
        <DateField
          variant="row"
          label="הטיפול הבא"
          placeholder="בלי תזכורת"
          value={draft.nextDueDate ?? ''}
          detail="נזכיר לכם"
          onChange={(v) => set('nextDueDate', v || undefined)}
          presets={EXPIRY_PRESETS}
        />
        <InputRow label="הערות" value={draft.notes ?? ''} onChangeText={(v) => set('notes', v || undefined)} multiline placeholder="מה עוד כדאי לזכור" />
      </FieldGroup>
    </FormSheet>
  )
}
