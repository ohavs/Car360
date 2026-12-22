import { useRouter } from 'expo-router'
import { Plus, Wrench } from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { carDisplayName } from '@shared/reminders'
import type { ServiceRecord } from '@shared/types'
import { agoLabel, dueLabel, dueStatus, formatDate, formatMoney, formatNumber } from '@shared/utils'
import { useGarage } from '../../../data/CarsProvider'
import { useLiveSub } from '../../../data/live'
import { useCarParam } from '../../../features/cars/useCarParam'
import { useRecordActions } from '../../../features/forms/useRecordActions'
import { radius, space } from '../../../theme/tokens'
import { AppBar, Button, EmptyState, FAB, FieldGroup, PhotoViewer, RecordRow, Screen, Skeleton, StatusChip, Text } from '../../../ui'

/** A car's services, a year at a time, newest first. */
export default function ServicesScreen() {
  const { id, car } = useCarParam()
  const { items, loading } = useLiveSub<ServiceRecord>(id, 'services')
  const [viewing, setViewing] = useState<{ photos: string[]; index: number; title: string } | null>(null)
  const router = useRouter()
  const actions = useRecordActions()
  const editable = useGarage().canEdit(id)
  const add = () => router.push(`/car/${id}/service-edit`)

  const { years, total } = useMemo(() => {
    const sorted = [...items].sort((a, b) => b.date.localeCompare(a.date))
    const out: { year: string; sum: number; items: ServiceRecord[] }[] = []
    let all = 0
    for (const s of sorted) {
      const year = s.date.slice(0, 4)
      let group = out[out.length - 1]
      if (group?.year !== year) out.push((group = { year, sum: 0, items: [] }))
      group.items.push(s)
      group.sum += s.cost ?? 0
      all += s.cost ?? 0
    }
    return { years: out, total: all }
  }, [items])
  const last = years[0]?.items[0]

  return (
    <Screen
      header={<AppBar title="טיפולים ותיקונים" subtitle={car ? carDisplayName(car) : undefined} back />}
      fab={items.length > 0 && editable ? <FAB icon={Plus} label="טיפול חדש" onPress={add} /> : undefined}
    >
      {loading && items.length === 0 ? (
        [0, 1, 2].map((i) => <Skeleton key={i} height={88} radius={radius.card} />)
      ) : items.length === 0 ? (
        <EmptyState
          icon={Wrench}
          title="אין טיפולים מתועדים"
          subtitle="תיעוד טיפולים שומר על ערך הרכב ועוזר לזכור מה נעשה ומתי"
          action={editable ? <Button label="תיעוד טיפול ראשון" icon={Plus} onPress={add} /> : undefined}
        />
      ) : (
        <>
          <View style={styles.summary}>
            <Text variant="headline">{formatMoney(total)}</Text>
            <Text variant="caption" tone="muted">
              {`${items.length} טיפולים${last ? ` · האחרון ${agoLabel(last.date)}` : ''}`}
            </Text>
          </View>
          {years.map((y) => (
            <FieldGroup key={y.year} title={y.sum > 0 ? `${y.year} · ${formatMoney(y.sum)}` : y.year}>
              {y.items.map((s) => (
                <RecordRow
                  key={s.id}
                  title={s.title || `טיפול · ${s.photos.length} תמונות`}
                  meta={[formatDate(s.date), s.garage, s.odometer != null ? `${formatNumber(s.odometer)} ק״מ` : null].filter(Boolean).join(' · ')}
                  amount={s.cost != null ? formatMoney(s.cost) : undefined}
                  chips={
                    s.nextDueDate ? (
                      <StatusChip tone={dueStatus(s.nextDueDate)} label={`הבא: ${formatDate(s.nextDueDate)} · ${dueLabel(s.nextDueDate)}`} />
                    ) : undefined
                  }
                  thumbs={s.photos.map((p, i) => s.thumbs?.[i] ?? p)}
                  onThumb={(index) => setViewing({ photos: s.photos, index, title: s.title })}
                  note={s.notes}
                  onPress={() => router.push({ pathname: '/car/[id]/service-edit', params: { id: s.carId, rid: s.id } })}
                  onLongPress={() => actions.openService(s)}
                />
              ))}
            </FieldGroup>
          ))}
        </>
      )}
      {actions.element}
      {viewing && <PhotoViewer {...viewing} onClose={() => setViewing(null)} />}
    </Screen>
  )
}

const styles = StyleSheet.create({
  summary: { gap: 2, paddingHorizontal: space.xs },
})
