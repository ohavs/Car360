import { useRouter } from 'expo-router'
import { Sparkles, Wand2 } from 'lucide-react-native'
import { useCallback, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { carDisplayName } from '@shared/reminders'
import type { Car } from '@shared/types'
import { newId, todayISO } from '@shared/utils'
import { lookupVehicle } from '@shared/vehicleApi'
import { useGarage } from '../../data/CarsProvider'
import { deleteImage, isLocal, ModelNotReady, removeBackground, uploadImage } from '../../data/images'
import { deleteCar, saveCar } from '../../data/mutations'
import { space } from '../../theme/tokens'
import {
  Button,
  CarImage,
  DateField,
  EXPIRY_PRESETS,
  FieldGroup,
  GroupBlock,
  InputRow,
  NumberCell,
  PairRow,
  PhotoStrip,
  PlateField,
  TileStrip,
  useSnackbar,
} from '../../ui'
import { useAuth } from '../auth/AuthProvider'
import { BlocksEditor } from '../forms/BlocksEditor'
import { FormSheet, useSaver, useSheetRoute } from '../forms/FormSheet'
import { isDirty } from '../../lib/dirty'

const FUEL_TYPES = ['בנזין', 'דיזל', 'היברידי', 'חשמלי', 'גפ״מ (גז)'] as const

function emptyCar(uid: string, email: string): Car {
  return { id: newId(), ownerId: uid, ownerEmail: email, make: '', model: '', plate: '', blocks: [], sharedWith: [], createdAt: 0, updatedAt: 0 }
}

const IMAGE_KINDS = [
  { value: 'cutout' as const, label: 'רכב בלי רקע' },
  { value: 'photo' as const, label: 'תמונה רגילה' },
]

/**
 * New car or edit, as a sheet: the photo, the plate (and the one tap that
 * fills the rest from the licensing office), then a few boxes.
 */
export function CarForm({ initial }: { initial?: Car }) {
  const { user } = useAuth()
  const { setActiveCarId } = useGarage()
  const router = useRouter()
  const snack = useSnackbar()
  const [start] = useState(() => initial ?? emptyCar(user?.uid ?? '', user?.email ?? ''))
  const [draft, setDraft] = useState(start)
  const [errors, setErrors] = useState<{ name?: string; plate?: string }>({})
  const [fetching, setFetching] = useState(false)
  const [cutting, setCutting] = useState(false)
  const dirty = isDirty(draft, start)
  const { saving, run } = useSaver()
  // after a delete the car's own screens are gone too: back to the home screen
  const sheetRoute = useSheetRoute()
  const deleted = useRef(false)
  const onDismissed = useCallback(() => {
    if (deleted.current) router.dismissTo('/')
    else sheetRoute.onDismissed()
  }, [router, sheetRoute])
  const route = { ...sheetRoute, onDismissed }
  const isNew = !initial
  const isOwner = !initial || initial.ownerId === user?.uid

  const set = <K extends keyof Car>(key: K, value: Car[K]) => {
    setDraft((d) => ({ ...d, [key]: value }))
    if (key === 'plate') setErrors((e) => ({ ...e, plate: undefined }))
    if (key === 'make' || key === 'nickname') setErrors((e) => ({ ...e, name: undefined }))
  }

  const fetchByPlate = async () => {
    if (draft.plate.length < 5) return setErrors((e) => ({ ...e, plate: 'הזינו קודם מספר רישוי מלא' }))
    setFetching(true)
    const info = await lookupVehicle(draft.plate)
    setFetching(false)
    if (!info) return snack('לא נמצאו נתונים לרכב הזה במשרד התחבורה', { tone: 'error' })
    setDraft((d) => ({
      ...d,
      make: info.make ?? d.make,
      model: info.model ?? d.model,
      year: info.year ?? d.year,
      color: info.color ?? d.color,
      fuelType: info.fuelType ?? d.fuelType,
      vin: info.vin ?? d.vin,
      testExpiry: info.testExpiry ?? d.testExpiry,
    }))
    setErrors({})
    snack('הפרטים נמשכו ממשרד התחבורה', { tone: 'success' })
  }

  const cutOut = async () => {
    const original = draft.imageUrl
    if (!original) return
    setCutting(true)
    try {
      const cut = await removeBackground(original)
      setDraft((d) => ({ ...d, imageUrl: cut, imageKind: 'cutout' }))
      snack('הרקע הוסר', { tone: 'success', action: { label: 'ביטול', onPress: () => set('imageUrl', original) } })
    } catch (e) {
      snack(
        e instanceof ModelNotReady
          ? 'הכלי עוד יורד לטלפון מ-Google — נסו שוב בעוד דקה'
          : 'הרקע לא הוסר — נסו תמונה שבה הרכב שלם וברור',
        { tone: 'error' },
      )
    } finally {
      setCutting(false)
    }
  }

  const save = () => {
    const next: typeof errors = {}
    if (!draft.make.trim() && !draft.nickname?.trim()) next.name = 'מלאו יצרן או כינוי לרכב'
    if (draft.plate.length < 5) next.plate = 'חסר מספר רישוי'
    setErrors(next)
    if (next.name || next.plate) return

    void run(async () => {
      const now = Date.now()
      let imageUrl = draft.imageUrl
      if (imageUrl && isLocal(imageUrl)) imageUrl = await uploadImage(imageUrl, `cars/${draft.id}/hero-${now}.webp`, 'hero', `cars/${draft.id}`)
      const car: Car = {
        ...draft,
        make: draft.make.trim(),
        model: draft.model.trim(),
        nickname: draft.nickname?.trim() || undefined,
        imageUrl,
        createdAt: draft.createdAt || now,
        updatedAt: now,
      }
      await saveCar(car)
      if (initial?.imageUrl && initial.imageUrl !== imageUrl) void deleteImage(initial.imageUrl)
      snack(isNew ? `${carDisplayName(car)} נוסף לחניה` : `${carDisplayName(car)} עודכן`, { tone: 'success' })
      if (isNew) setActiveCarId(car.id)
      route.close()
    })
  }

  const remove = () =>
    void run(async () => {
      await deleteCar(start)
      snack(`${carDisplayName(start)} נמחק`, { tone: 'info' })
      deleted.current = true
      route.close()
    }, 'המחיקה נכשלה')

  const name = carDisplayName(draft)
  const saveLabel = isNew ? `הוספת ${draft.make.trim() || draft.nickname?.trim() ? name : 'רכב'} לחניה` : 'שמירת הפרטים'
  const fuels = [...FUEL_TYPES, ...(draft.fuelType && !FUEL_TYPES.includes(draft.fuelType as never) ? [draft.fuelType] : [])]

  return (
    <FormSheet
      route={route}
      carId={isNew ? undefined : start.id}
      title={isNew ? 'רכב חדש' : 'עריכת רכב'}
      subtitle={isNew ? undefined : carDisplayName(start)}
      dirty={dirty}
      saving={saving}
      saveLabel={saveLabel}
      saveHint={errors.name}
      onSave={save}
      onDelete={!isNew && isOwner ? remove : undefined}
      deleteTitle={`למחוק את ${carDisplayName(start)}?`}
      deleteMessage="הרכב יימחק יחד עם כל הטיפולים, הביטוחים, המסמכים, ההוצאות והתזכורות שלו. אי אפשר לשחזר."
    >
      {draft.imageUrl ? (
        <>
          <CarImage uri={draft.imageUrl} kind={draft.imageKind} height={160} />
          <View style={styles.row}>
            <View style={styles.flex}>
              <TileStrip tiles={IMAGE_KINDS} selected={draft.imageKind ?? 'cutout'} onSelect={(v) => set('imageKind', v)} bleed={false} />
            </View>
            <Button label="הסרת רקע" icon={Wand2} variant="text" loading={cutting} onPress={() => void cutOut()} />
          </View>
        </>
      ) : null}
      <PhotoStrip
        compact
        label="תמונת הרכב"
        multiple={false}
        photos={draft.imageUrl ? [draft.imageUrl] : []}
        onChange={(p) => set('imageUrl', p[0])}
      />

      <PlateField label="מספר רישוי" value={draft.plate} onChangeText={(v) => set('plate', v)} error={errors.plate} />
      <Button
        label="מילוי אוטומטי ממשרד התחבורה"
        icon={Sparkles}
        variant="tonal"
        loading={fetching}
        onPress={() => void fetchByPlate()}
      />

      <FieldGroup title="הרכב">
        <InputRow label="כינוי" placeholder="למשל: האוטו של אמא" value={draft.nickname ?? ''} onChangeText={(v) => set('nickname', v)} />
        <InputRow label="יצרן" placeholder={errors.name ? 'חסר' : undefined} value={draft.make} onChangeText={(v) => set('make', v)} />
        <InputRow label="דגם" value={draft.model} onChangeText={(v) => set('model', v)} />
        <InputRow
          label="שנת ייצור"
          value={draft.year ? String(draft.year) : ''}
          onChangeText={(v) => {
            const digits = v.replace(/\D/g, '').slice(0, 4)
            set('year', digits ? Number(digits) : undefined)
          }}
          keyboardType="number-pad"
          ltr
        />
        <InputRow label="צבע" value={draft.color ?? ''} onChangeText={(v) => set('color', v || undefined)} />
        <GroupBlock>
          <TileStrip tiles={fuels.map((f) => ({ value: f, label: f }))} selected={draft.fuelType} onSelect={(v) => set('fuelType', v)} bleed={false} />
        </GroupBlock>
        <InputRow
          label="שלדה (VIN)"
          value={draft.vin ?? ''}
          onChangeText={(v) => set('vin', v.toUpperCase() || undefined)}
          autoCapitalize="characters"
          ltr
        />
      </FieldGroup>

      <FieldGroup title="קילומטראז׳ וטיפולים">
        <PairRow>
          <NumberCell
            label="מד אוץ היום"
            suffix="ק״מ"
            value={draft.odometer}
            onChangeValue={(v) => setDraft((d) => ({ ...d, odometer: v, odometerAt: v ? todayISO() : undefined }))}
          />
          <NumberCell label="טיפול כל" suffix="ק״מ" value={draft.serviceIntervalKm} onChangeValue={(v) => set('serviceIntervalKm', v)} />
        </PairRow>
      </FieldGroup>

      <FieldGroup title="תאריכים">
        <DateField
          variant="row"
          label="תוקף טסט"
          placeholder="לא הוזן"
          detail="נזכיר לפני"
          value={draft.testExpiry ?? ''}
          onChange={(v) => set('testExpiry', v || undefined)}
          presets={EXPIRY_PRESETS}
        />
        <DateField
          variant="row"
          label="רישיון רכב"
          placeholder="לא הוזן"
          value={draft.licenseExpiry ?? ''}
          onChange={(v) => set('licenseExpiry', v || undefined)}
          presets={EXPIRY_PRESETS}
        />
      </FieldGroup>

      <BlocksEditor blocks={draft.blocks} onChange={(b) => set('blocks', b)} />
      <FieldGroup>
        <InputRow label="הערות" value={draft.notes ?? ''} onChangeText={(v) => set('notes', v || undefined)} multiline placeholder="מה עוד כדאי לזכור" />
      </FieldGroup>
    </FormSheet>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm, alignItems: 'center', justifyContent: 'space-between' },
  flex: { flex: 1 },
})
