import { useRouter } from 'expo-router'
import { Phone, Plus, Shield } from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { Linking } from 'react-native'
import { carDisplayName } from '@shared/reminders'
import type { InsuranceRecord } from '@shared/types'
import { dueLabel, dueStatus, formatDate, formatMoney, todayISO } from '@shared/utils'
import { useLiveSub } from '../../../data/live'
import { useCarParam } from '../../../features/cars/useCarParam'
import { useRecordActions } from '../../../features/forms/useRecordActions'
import { radius } from '../../../theme/tokens'
import { AppBar, Button, EmptyState, FAB, FieldGroup, PhotoViewer, RecordRow, Screen, Skeleton, StatusChip } from '../../../ui'

/** A car's policies: the ones in force first, then the ones that ended. */
export default function InsuranceScreen() {
  const { id, car } = useCarParam()
  const { items, loading } = useLiveSub<InsuranceRecord>(id, 'insurances')
  const [viewing, setViewing] = useState<{ photos: string[]; index: number; title: string } | null>(null)
  const router = useRouter()
  const actions = useRecordActions()
  const add = () => router.push(`/car/${id}/insurance-edit`)

  const { active, past } = useMemo(() => {
    const today = todayISO()
    const sorted = [...items].sort((a, b) => (b.endDate ?? '').localeCompare(a.endDate ?? ''))
    return {
      active: sorted.filter((p) => !p.endDate || p.endDate >= today).reverse(), // soonest to end first
      past: sorted.filter((p) => p.endDate && p.endDate < today),
    }
  }, [items])

  const row = (p: InsuranceRecord) => {
    const title = [`ביטוח ${p.kind}`, p.company].filter(Boolean).join(' · ')
    const inForce = !p.endDate || p.endDate >= todayISO()
    return (
      <RecordRow
        key={p.id}
        title={title}
        meta={[p.startDate && p.endDate ? `${formatDate(p.startDate)} – ${formatDate(p.endDate)}` : p.endDate && `עד ${formatDate(p.endDate)}`, p.policyNumber && `פוליסה ${p.policyNumber}`]
          .filter(Boolean)
          .join(' · ')}
        amount={p.cost != null ? formatMoney(p.cost) : undefined}
        chips={
          inForce || p.agentName || p.blocks?.length ? (
            <>
              {inForce && p.endDate ? <StatusChip tone={dueStatus(p.endDate)} label={dueLabel(p.endDate)} /> : null}
              {p.agentName ? <StatusChip tone="neutral" label={`סוכן: ${p.agentName}`} /> : null}
              {p.blocks?.map((b) => (
                <StatusChip key={b.id} tone="neutral" label={`${b.title}: ${b.type === 'date' ? formatDate(b.value) : b.value || '—'}`} />
              ))}
            </>
          ) : undefined
        }
        thumbs={p.photos.map((ph, i) => p.thumbs?.[i] ?? ph)}
        onThumb={(index) => setViewing({ photos: p.photos, index, title })}
        note={p.notes}
        footer={
          inForce && p.agentPhone ? (
            <Button
              label={`חיוג לסוכן${p.agentName ? ` · ${p.agentName}` : ''}`}
              icon={Phone}
              variant="tonal"
              onPress={() => void Linking.openURL(`tel:${p.agentPhone}`)}
            />
          ) : undefined
        }
        onPress={() => router.push({ pathname: '/car/[id]/insurance-edit', params: { id: p.carId, rid: p.id } })}
        onLongPress={() => actions.openPolicy(p)}
      />
    )
  }

  return (
    <Screen
      header={<AppBar title="ביטוחים" subtitle={car ? carDisplayName(car) : undefined} back />}
      fab={items.length > 0 ? <FAB icon={Plus} label="פוליסה חדשה" onPress={add} /> : undefined}
    >
      {loading && items.length === 0 ? (
        [0, 1].map((i) => <Skeleton key={i} height={110} radius={radius.card} />)
      ) : items.length === 0 ? (
        <EmptyState
          icon={Shield}
          title="אין פוליסות ביטוח"
          subtitle="פוליסות שתוסיפו יופיעו כאן, עם תזכורת לפני שהן נגמרות"
          action={<Button label="הוספת פוליסה" icon={Plus} onPress={add} />}
        />
      ) : (
        <>
          {active.length > 0 ? <FieldGroup title="בתוקף">{active.map(row)}</FieldGroup> : null}
          {past.length > 0 ? <FieldGroup title="קודמות">{past.map(row)}</FieldGroup> : null}
        </>
      )}
      {actions.element}
      {viewing && <PhotoViewer {...viewing} onClose={() => setViewing(null)} />}
    </Screen>
  )
}
