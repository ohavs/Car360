import { useRouter } from 'expo-router'
import { Bell, BellOff, BellPlus, Car, CheckCircle2, FileText, Shield, Wrench, type LucideIcon } from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { carDisplayName } from '@shared/reminders'
import type { Car as CarModel, CustomReminder, DerivedReminder } from '@shared/types'
import { dueLabel, formatDate } from '@shared/utils'
import { useGarage } from '../../data/CarsProvider'
import { useReminders } from '../../data/RemindersProvider'
import { useNotifications } from '../../features/notifications/NotificationsProvider'
import { ReminderSheet } from '../../features/reminders/ReminderSheet'
import { useReminderOpener, type QuickAction } from '../../features/reminders/useReminderOpener'
import { useTheme } from '../../theme/ThemeProvider'
import { radius, space } from '../../theme/tokens'
import {
  ActionPill,
  AppBar,
  Button,
  Card,
  CarThumb,
  EmptyState,
  FAB,
  ListItem,
  Screen,
  SectionHeader,
  Skeleton,
  Text,
} from '../../ui'

const SOURCE: Record<DerivedReminder['source'], { label: string; icon: LucideIcon }> = {
  test: { label: 'טסט', icon: Car },
  license: { label: 'רישיון', icon: FileText },
  insurance: { label: 'ביטוח', icon: Shield },
  service: { label: 'טיפול', icon: Wrench },
  block: { label: 'מותאם אישית', icon: Bell },
  custom: { label: 'תזכורת', icon: Bell },
}

/** Everything that is coming up, across all cars, in the order it matters. */
const GROUPS: { title: string; test: (d: number) => boolean }[] = [
  { title: 'באיחור', test: (d) => d < 0 },
  { title: 'השבוע', test: (d) => d >= 0 && d <= 7 },
  { title: 'החודש', test: (d) => d > 7 && d <= 30 },
  { title: 'בהמשך', test: (d) => d > 30 },
]

export default function RemindersScreen() {
  const { cars, loading: carsLoading, activeCar, canEdit } = useGarage()
  // a new reminder needs a car the user may write to (not one shared view-only)
  const canAdd = cars.some((c) => canEdit(c.id))
  const { reminders, customs, loading } = useReminders()
  const router = useRouter()
  const { permission, canAsk, requestPermission } = useNotifications()
  const { colors } = useTheme()
  // null: closed · 'new' · a reminder to edit
  const [editing, setEditing] = useState<CustomReminder | 'new' | null>(null)
  const opener = useReminderOpener(cars, customs, activeCar?.id)

  const finished = useMemo(
    () =>
      customs
        .filter((c) => c.done)
        .sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? '') || b.updatedAt - a.updatedAt)
        .slice(0, 10),
    [customs],
  )
  const carOf = (id: string) => cars.find((c) => c.id === id)
  const carName = (id: string) => {
    const car = cars.find((c) => c.id === id)
    return car ? carDisplayName(car) : ''
  }
  const groups = useMemo(
    () => GROUPS.map((g) => ({ ...g, items: reminders.filter((r) => g.test(r.daysLeft)) })).filter((g) => g.items.length),
    [reminders],
  )

  return (
    <Screen
      header={<AppBar title="תזכורות" subtitle="טסט, ביטוחים, טיפולים — הכול במקום אחד" />}
      fab={canAdd ? <FAB icon={BellPlus} label="תזכורת חדשה" onPress={() => setEditing('new')} /> : undefined}
    >
      {permission !== 'granted' && (
        <Card onPress={() => void (canAsk ? requestPermission() : router.push('/notifications'))} accessibilityLabel="הפעלת התראות">
          <View style={styles.offRow}>
            <BellOff size={20} color={colors.danger} strokeWidth={2} />
            <View style={styles.flex}>
              <Text variant="bodyStrong">ההתראות כבויות</Text>
              <Text variant="caption" tone="muted">
                התזכורות מופיעות כאן, אבל לא יקפצו בטלפון. הקישו להפעלה.
              </Text>
            </View>
          </View>
        </Card>
      )}
      {carsLoading || loading ? (
        <View style={styles.stack}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={72} radius={radius.card} />
          ))}
        </View>
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="אין תזכורות"
          subtitle="תאריכי טסט, ביטוח וטיפולים יופיעו כאן לבד — ואפשר גם להוסיף תזכורת משלכם"
          action={canAdd ? <Button label="תזכורת חדשה" icon={BellPlus} onPress={() => setEditing('new')} /> : undefined}
        />
      ) : (
        groups.map((g) => (
          <View key={g.title} style={styles.stack}>
            <SectionHeader title={`${g.title} · ${g.items.length}`} />
            <Card padded={false}>
              {g.items.map((r) => (
                <ReminderRow
                  key={r.key}
                  reminder={r}
                  car={cars.find((c) => c.id === r.carId)}
                  onPress={() => opener.openReminder(r)}
                  action={opener.quickAction(r)}
                />
              ))}
            </Card>
          </View>
        ))
      )}
      {finished.length > 0 && !(carsLoading || loading) && (
        <View style={styles.stack}>
          <SectionHeader title="בוצעו לאחרונה" />
          <Card padded={false}>
            {finished.map((c) => (
              <ListItem
                key={`${c.carId}:${c.id}`}
                leading={<CarThumb uri={carOf(c.carId)?.imageUrl} kind={carOf(c.carId)?.imageKind} badge={CheckCircle2} />}
                overline={carName(c.carId)}
                title={c.title}
                subtitle={c.doneAt ? `בוצע ב-${formatDate(c.doneAt)}` : 'בוצע'}
                onPress={() => setEditing(c)}
              />
            ))}
          </Card>
        </View>
      )}
      {opener.sheet}
      {editing && (
        <ReminderSheet
          cars={cars}
          defaultCarId={activeCar?.id}
          reminder={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </Screen>
  )
}

/** A reminder is a regular list row, with its one action at the end. */
function ReminderRow({
  reminder: r,
  car,
  onPress,
  action,
}: {
  reminder: DerivedReminder
  car?: CarModel
  onPress: () => void
  action: QuickAction | null
}) {
  const { icon: Icon, label } = SOURCE[r.source]
  return (
    <ListItem
      leading={<CarThumb uri={car?.imageUrl ?? r.carImage} kind={car?.imageKind} badge={Icon} />}
      overline={r.carName}
      title={r.title}
      titleLines={2}
      subtitle={`${dueLabel(r.dueDate)} · ${formatDate(r.dueDate)}${r.time ? ` ${r.time}` : ''} · ${label}`}
      onPress={onPress}
      trailing={
        action ? <ActionPill icon={action.icon} label={action.label} onPress={action.run} accessibilityLabel={`${action.label}: ${r.title}`} /> : undefined
      }
    />
  )
}

const styles = StyleSheet.create({
  stack: {
    gap: space.sm,
  },
  flex: {
    flex: 1,
  },
  offRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
})
