import { useMemo, useState } from 'react'
import { carDisplayName } from '@shared/reminders'
import type { Car, InsuranceKind, InsuranceRecord } from '@shared/types'
import { daysUntil, formatDate, formatNumber, newId, todayISO } from '@shared/utils'
import { deleteImage, removedPhotos, storePhotos } from '../../data/images'
import { useLiveSub } from '../../data/live'
import { deleteRecord, saveRecord } from '../../data/mutations'
import { DateField, FieldGroup, GroupBlock, InputRow, NumberCell, PhotoStrip, TileStrip, TitleInput, useSnackbar } from '../../ui'
import { BlocksEditor } from '../forms/BlocksEditor'
import { FormSheet, useEditMode, useSaver, useSheetRoute } from '../forms/FormSheet'
import { scanPolicy, type PolicyFields } from '../scan/smartScan'
import { useSmartFill } from '../scan/useSmartFill'
import { isDirty } from '../../lib/dirty'

const KINDS: InsuranceKind[] = ['חובה', 'מקיף', 'צד ג׳', 'אחר']

const POLICY_LABELS: Record<keyof PolicyFields, string> = {
  kind: 'סוג',
  company: 'חברה',
  policyNumber: 'מספר פוליסה',
  startDate: 'תחילת תוקף',
  endDate: 'סיום תוקף',
  cost: 'עלות',
  agentName: 'שם הסוכן',
  agentPhone: 'טלפון הסוכן',
}

function inAYear(from: string): string {
  const d = new Date(`${from}T00:00:00`)
  d.setFullYear(d.getFullYear() + 1)
  d.setDate(d.getDate() - 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function dayAfter(iso: string): string {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** "בעוד 3 חודשים" / "הסתיימה" - how far the end date is, read at a glance. */
function endDetail(iso: string): string | undefined {
  if (!iso) return undefined
  const days = daysUntil(iso)
  if (days < 0) return 'הסתיימה'
  if (days === 0) return 'מסתיימת היום'
  if (days < 45) return `בעוד ${days} ימים`
  return `בעוד ${Math.round(days / 30.4)} חודשים`
}

/**
 * A policy, as a sheet: the company large, its kind as tiles, one box for
 * the dates and the cost, the policy photos as one line, the agent, and the
 * user's own fields. The button says what will be saved.
 */
export function InsuranceForm({
  car,
  initial,
  renewKind,
  previous,
}: {
  car: Car
  initial?: InsuranceRecord
  /** "חידשתי": a new policy of this kind, starting when the previous one ends */
  renewKind?: InsuranceKind
  previous?: InsuranceRecord
}) {
  const snack = useSnackbar()
  const route = useSheetRoute()
  const mode = useEditMode(!initial)
  const [start] = useState<InsuranceRecord>(() => {
    if (initial) return initial
    const startDate = previous?.endDate ? dayAfter(previous.endDate) : todayISO()
    return {
      id: newId(),
      carId: car.id,
      company: previous?.company ?? '',
      kind: renewKind ?? 'חובה',
      agentName: previous?.agentName,
      agentPhone: previous?.agentPhone,
      startDate,
      endDate: inAYear(startDate),
      photos: [],
      createdAt: 0,
      updatedAt: 0,
    }
  })
  const [draft, setDraft] = useState(start)
  const [errors, setErrors] = useState<{ company?: string; endDate?: string }>({})
  const dirty = isDirty(draft, start)
  const { saving, run } = useSaver()
  const set = <K extends keyof InsuranceRecord>(key: K, value: InsuranceRecord[K]) => setDraft((d) => ({ ...d, [key]: value }))
  const setCompany = (company: string) => {
    set('company', company)
    setErrors((e) => ({ ...e, company: undefined }))
  }

  // companies already used for this car, newest first - one tap instead of typing
  const history = useLiveSub<InsuranceRecord>(car.id, 'insurances')
  const companies = useMemo(() => {
    const seen = new Set<string>()
    for (const p of [...history.items].sort((a, b) => (b.endDate ?? '').localeCompare(a.endDate ?? ''))) {
      const c = p.company?.trim()
      if (c) seen.add(c)
    }
    return [...seen].slice(0, 6).map((c) => ({ value: c, label: c }))
  }, [history.items])

  const smart = useSmartFill<PolicyFields>({
    subject: 'הפוליסה',
    read: scanPolicy,
    labels: POLICY_LABELS,
    openOnStart: !initial,
    onResult: (f, pages) => {
      setDraft((d) => ({
        ...d,
        ...f,
        // a start date alone: the policy runs a year, like a typed one
        endDate: f.endDate ?? (f.startDate ? inAYear(f.startDate) : d.endDate),
        photos: [...d.photos, ...pages],
      }))
      setErrors({})
    },
  })

  const save = () => {
    const next: typeof errors = {}
    if (!draft.company.trim() && draft.photos.length === 0) next.company = 'מלאו חברת ביטוח או צרפו צילום פוליסה'
    if (!draft.endDate) next.endDate = 'חסר תאריך סיום — ממנו נזכיר לחדש'
    if (draft.startDate && draft.endDate && draft.endDate < draft.startDate) next.endDate = 'הסיום לפני ההתחלה'
    setErrors(next)
    if (next.company || next.endDate) return

    void run(async () => {
      const now = Date.now()
      const { photos, thumbs } = await storePhotos(
        draft.photos,
        initial,
        `cars/${car.id}/insurance`,
        draft.id,
        `cars/${car.id}/insurances/${draft.id}`,
      )
      await saveRecord('insurances', {
        ...draft,
        company: draft.company.trim(),
        photos,
        thumbs,
        blocks: draft.blocks?.length ? draft.blocks : undefined,
        createdAt: draft.createdAt || now,
        updatedAt: now,
      })
      removedPhotos(initial, photos).forEach((u) => void deleteImage(u))
      snack(initial ? 'הפוליסה עודכנה' : 'הפוליסה נשמרה', { tone: 'success' })
      route.close()
    })
  }

  const remove = () =>
    void run(async () => {
      await deleteRecord('insurances', start)
      snack('הפוליסה נמחקה', { tone: 'info' })
      route.close()
    }, 'המחיקה נכשלה')

  // the button says what will be saved
  const summary = [draft.kind, draft.endDate ? `עד ${formatDate(draft.endDate)}` : null, draft.cost != null ? `${formatNumber(draft.cost)} ₪` : null]
    .filter(Boolean)
    .join(' · ')
  const saveLabel = `${initial ? 'שמירת הפוליסה' : 'הוספת פוליסה'} · ${summary}`

  return (
    <FormSheet
      route={route}
      mode={mode}
      carId={car.id}
      title={initial ? (mode.editing ? 'עריכת פוליסה' : 'פוליסה') : renewKind ? `חידוש ביטוח ${renewKind}` : 'פוליסה חדשה'}
      subtitle={carDisplayName(car)}
      dirty={dirty}
      saving={saving}
      saveLabel={saveLabel}
      saveHint={errors.endDate}
      onSave={save}
      onDelete={initial ? remove : undefined}
      deleteTitle="למחוק את הפוליסה?"
      deleteMessage={`ביטוח ${start.kind}${start.company ? ` ב${start.company}` : ''} יימחק יחד עם הצילומים שלו. אי אפשר לשחזר.`}
    >
      {smart.status}
      <TitleInput value={draft.company} onChangeText={setCompany} placeholder="חברת הביטוח" error={errors.company} />
      {mode.editing && companies.length > 0 && !companies.some((c) => c.value === draft.company) ? (
        <TileStrip tiles={companies} selected={draft.company} onSelect={setCompany} />
      ) : null}

      <FieldGroup title="סוג ביטוח">
        <GroupBlock>
          <TileStrip tiles={KINDS.map((k) => ({ value: k, label: k }))} selected={draft.kind} onSelect={(v) => set('kind', v)} bleed={false} />
        </GroupBlock>
        <DateField
          variant="row"
          label="מתחילה"
          placeholder="לא ידוע"
          value={draft.startDate ?? ''}
          onChange={(v) => setDraft((d) => ({ ...d, startDate: v || undefined, endDate: v && !initial ? inAYear(v) : d.endDate }))}
        />
        <DateField
          variant="row"
          label="מסתיימת"
          placeholder="חסר"
          value={draft.endDate}
          detail={endDetail(draft.endDate)}
          onChange={(v) => {
            set('endDate', v)
            setErrors((e) => ({ ...e, endDate: undefined }))
          }}
          min={draft.startDate}
          clearable={false}
        />
        <NumberCell label="עלות שנתית" suffix="₪" decimal value={draft.cost} onChangeValue={(v) => set('cost', v)} />
        <InputRow label="מס׳ פוליסה" value={draft.policyNumber ?? ''} onChangeText={(v) => set('policyNumber', v || undefined)} ltr />
      </FieldGroup>

      <PhotoStrip compact label="צילומי פוליסה" photos={draft.photos} onChange={(p) => set('photos', p)} />
      {smart.sheet}

      <FieldGroup title="סוכן">
        <InputRow label="שם" value={draft.agentName ?? ''} onChangeText={(v) => set('agentName', v || undefined)} placeholder="שם הסוכן" />
        <InputRow
          label="טלפון"
          value={draft.agentPhone ?? ''}
          onChangeText={(v) => set('agentPhone', v.replace(/[^\d+\-\s]/g, '') || undefined)}
          keyboardType="phone-pad"
          ltr
        />
      </FieldGroup>

      <BlocksEditor blocks={draft.blocks ?? []} onChange={(b) => set('blocks', b)} />
      <FieldGroup>
        <InputRow label="הערות" value={draft.notes ?? ''} onChangeText={(v) => set('notes', v || undefined)} multiline placeholder="מה עוד כדאי לזכור" />
      </FieldGroup>
    </FormSheet>
  )
}
