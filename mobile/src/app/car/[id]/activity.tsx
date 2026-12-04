import { Clock } from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { carDisplayName } from '@shared/reminders'
import type { ExpenseRecord } from '@shared/types'
import { useCarParam } from '../../../features/cars/useCarParam'
import { ExpenseSheet } from '../../../features/expenses/ExpenseSheet'
import { useRecordActions } from '../../../features/forms/useRecordActions'
import { useActivity, useCarRecords, type ActivityItem } from '../../../features/home/activity'
import { radius, space } from '../../../theme/tokens'
import { AppBar, Card, EmptyState, ListItem, Screen, SectionHeader, Skeleton } from '../../../ui'

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר']

/** The car's whole history, a month at a time. */
export default function ActivityScreen() {
  const { id, car } = useCarParam()
  const records = useCarRecords(id)
  const [editing, setEditing] = useState<ExpenseRecord | null>(null)
  const { openService, openPolicy, element: actions } = useRecordActions()
  const { items, loading } = useActivity(car, records, { expense: setEditing, serviceActions: openService, policyActions: openPolicy })

  const months = useMemo(() => {
    const out: { key: string; title: string; items: ActivityItem[] }[] = []
    for (const a of items) {
      const key = a.at.slice(0, 7)
      let month = out[out.length - 1]
      if (month?.key !== key) {
        const [y, m] = key.split('-').map(Number)
        month = { key, title: `${MONTHS[m - 1] ?? ''} ${y}`, items: [] }
        out.push(month)
      }
      month.items.push(a)
    }
    return out
  }, [items])

  return (
    <Screen header={<AppBar title="כל הפעילות" subtitle={car ? carDisplayName(car) : undefined} back />}>
      {loading && items.length === 0 ? (
        <View style={styles.skeleton}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={64} radius={radius.card} />
          ))}
        </View>
      ) : months.length === 0 ? (
        <EmptyState icon={Clock} title="עוד אין כאן כלום" subtitle="טיפולים, מסמכים, פוליסות והוצאות שתוסיפו יופיעו כאן" />
      ) : (
        months.map((m) => (
          <View key={m.key} style={styles.month}>
            <SectionHeader title={m.title} />
            <Card padded={false}>
              {m.items.map((a) => (
                <ListItem
                  key={a.key}
                  icon={a.icon}
                  title={a.title}
                  subtitle={a.subtitle}
                  note={a.note}
                  trailing={a.trailing}
                  onPress={a.onPress}
                  onLongPress={a.onLongPress}
                />
              ))}
            </Card>
          </View>
        ))
      )}
      {editing && car && <ExpenseSheet key={editing.id} car={car} expense={editing} onClose={() => setEditing(null)} />}
      {actions}
    </Screen>
  )
}

const styles = StyleSheet.create({
  skeleton: { gap: space.md },
  month: { gap: space.sm },
})
