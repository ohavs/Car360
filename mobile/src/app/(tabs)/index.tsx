import { Image } from 'expo-image'
import { useRouter } from 'expo-router'
import {
  BarChart3,
  BellPlus,
  CarFront,
  CheckCircle2,
  Clock,
  FilePlus2,
  FileSearch,
  FileText,
  Fuel,
  Gauge,
  LifeBuoy,
  Plus,
  Search,
  Shield,
  Sparkles,
  WifiOff,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { carDisplayName } from '@shared/reminders'
import type { ExpenseRecord } from '@shared/types'
import { agoLabel, dueLabel, dueStatus, formatNumber } from '@shared/utils'
import { useGarage } from '../../data/CarsProvider'
import { useReminders } from '../../data/RemindersProvider'
import { useAuth } from '../../features/auth/AuthProvider'
import { CarPager } from '../../features/cars/CarPager'
import { DocumentSheet } from '../../features/documents/DocumentSheet'
import { NotifyPrompt } from '../../features/notifications/NotifyPrompt'
import { ReminderSheet } from '../../features/reminders/ReminderSheet'
import { useReminderOpener } from '../../features/reminders/useReminderOpener'
import { useRecordActions } from '../../features/forms/useRecordActions'
import { AttentionCard } from '../../features/home/AttentionCard'
import { useActivity, useCarRecords } from '../../features/home/activity'
import { ExpensesSheet } from '../../features/home/ExpensesSheet'
import { useTileFacts } from '../../features/home/facts'
import { ExpenseSheet, OdometerSheet } from '../../features/expenses/ExpenseSheet'
import { currentOdometer, readings, type Reading } from '@shared/odometer'
import { useUpdates } from '../../features/updates/UpdateProvider'
import { WhatsNewSheet } from '../../features/updates/WhatsNewSheet'
import { useTheme } from '../../theme/ThemeProvider'
import { icon, radius, space } from '../../theme/tokens'
import {
  AppBar,
  Button,
  Card,
  EmptyState,
  FAB,
  IconButton,
  ListItem,
  NavTile,
  Plate,
  Screen,
  SectionHeader,
  Sheet,
  Skeleton,
  StatusDot,
  Text,
  TileGrid,
  Touchable,
} from '../../ui'

const RECENT = 5

export default function HomeScreen() {
  const { user } = useAuth()
  const { cars, loading, error, activeCar, setActiveCarId } = useGarage()
  const { reminders, customs } = useReminders()
  const { hasUpdate, justUpdatedTo, whatsNew, dismissJustUpdated } = useUpdates()
  const router = useRouter()
  const { colors } = useTheme()
  const [sheet, setSheet] = useState<'quick' | 'document' | 'reminder' | 'expenses' | 'expense' | 'odometer' | null>(null)
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null)
  const opener = useReminderOpener(cars, customs, activeCar?.id)
  const { openService, openPolicy, element: recordActionsSheet } = useRecordActions()

  const carReminders = useMemo(() => reminders.filter((r) => r.carId === activeCar?.id), [reminders, activeCar?.id])
  const records = useCarRecords(activeCar?.id)
  const { services, insurances, expenses } = records
  const activity = useActivity(activeCar, records, { expense: setEditingExpense, serviceActions: openService, policyActions: openPolicy })
  const facts = useTileFacts(records)
  const firstName = user?.displayName.split(' ')[0] ?? ''

  return (
    <Screen
      header={
        <AppBar
          title={`שלום, ${firstName}`}
          actions={
            <>
              <IconButton icon={Search} label="חיפוש" onPress={() => router.push('/search')} />
              <Touchable
                feedback="scale"
                onPress={() => router.push('/settings')}
                accessibilityLabel="פרופיל והגדרות"
                style={[styles.avatar, { backgroundColor: colors.surfaceContainer }]}
              >
                {user?.photoUrl ? (
                  <Image source={user.photoUrl} style={styles.avatarImage} />
                ) : (
                  <Text variant="label">{firstName.slice(0, 1)}</Text>
                )}
              </Touchable>
            </>
          }
        />
      }
      fab={activeCar ? <FAB icon={Plus} label="הוספה" onPress={() => setSheet('quick')} /> : undefined}
    >
      {justUpdatedTo && whatsNew.length === 0 && (
        <Banner icon={CheckCircle2} tone="success" text={`Car360 עודכן לגרסה ${justUpdatedTo}`} onDismiss={dismissJustUpdated} />
      )}
      {hasUpdate && (
        <Card
          onPress={() => router.push({ pathname: '/settings', params: { focus: 'update' } })}
          accessibilityLabel="עדכון זמין — פרטים והתקנה"
        >
          <View style={styles.row}>
            <Sparkles size={20} color={colors.brand} strokeWidth={2} />
            <Text variant="bodyStrong" style={styles.flex}>
              גרסה חדשה זמינה
            </Text>
            <Text variant="label" tone="brand">
              לעדכון
            </Text>
          </View>
        </Card>
      )}
      {error && <Banner icon={WifiOff} tone="danger" text="לא הצלחנו לטעון את הרכבים. בדקו את החיבור." />}

      {loading ? (
        <HomeSkeleton />
      ) : !activeCar ? (
        <EmptyState
          icon={CarFront}
          title="עדיין אין רכבים"
          subtitle="הוסיפו את הרכב הראשון — עם מספר הרישוי נמלא את רוב הפרטים לבד"
          action={<Button label="הוספת רכב" icon={Plus} onPress={() => router.push('/car/new')} />}
        />
      ) : (
        <>
          <View>
            <CarPager cars={cars} activeId={activeCar.id} onChange={setActiveCarId} onPressCar={(id) => router.push(`/car/${id}`)} />
            {/* the plate, and next to it the two things read most: the test and the km */}
            <View style={styles.plateRow}>
              <Plate plate={activeCar.plate} />
              <View style={styles.lines}>
                <TestLine testExpiry={activeCar.testExpiry} onPress={() => opener.openTest(activeCar.id)} />
                <OdometerLine
                  reading={currentOdometer(readings(activeCar, services.items, expenses.items))}
                  onPress={() => setSheet('odometer')}
                />
              </View>
            </View>
          </View>

          <AttentionCard reminders={carReminders} onOpen={opener.openReminder} action={opener.quickAction} />

          <TileGrid>
            <NavTile icon={Wrench} label="טיפולים" detail={facts.services} onPress={() => router.push(`/car/${activeCar.id}/services`)} />
            <NavTile
              icon={Shield}
              label="ביטוח"
              detail={facts.insurance.text}
              tone={facts.insurance.tone}
              onPress={() => router.push(`/car/${activeCar.id}/insurance`)}
            />
            <NavTile icon={FileText} label="מסמכים" detail={facts.documents} onPress={() => router.push(`/car/${activeCar.id}/documents`)} />
            <NavTile icon={BarChart3} label="הוצאות" detail={facts.expenses} onPress={() => setSheet('expenses')} />
            <NavTile icon={LifeBuoy} label="תא כפפות" detail="ביטוח, רישיון וחירום" onPress={() => router.push(`/car/${activeCar.id}/glovebox`)} />
            <NavTile
              icon={FileSearch}
              label="דוח רכב"
              detail="ממשרד התחבורה"
              onPress={() => router.push({ pathname: '/report', params: { plate: activeCar.plate } })}
            />
          </TileGrid>

          <SectionHeader
            title="לאחרונה"
            action={
              activity.items.length > RECENT ? (
                <Touchable borderless onPress={() => router.push(`/car/${activeCar.id}/activity`)} accessibilityRole="button" style={styles.all}>
                  <Text variant="label" tone="brand">
                    הכול
                  </Text>
                </Touchable>
              ) : undefined
            }
          />
          <Card padded={false}>
            {activity.loading && activity.items.length === 0 ? (
              <View style={styles.pad}>
                <Skeleton height={44} />
              </View>
            ) : activity.items.length === 0 ? (
              <ListItem icon={Clock} title="עוד אין כאן כלום" subtitle="טיפולים, מסמכים ופוליסות שתוסיפו יופיעו כאן" />
            ) : (
              activity.items
                .slice(0, RECENT)
                .map((a) => (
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
                ))
            )}
          </Card>
        </>
      )}

      {activeCar && (
        <Sheet visible={sheet === 'quick'} onClose={() => setSheet(null)} title={`הוספה ל${carDisplayName(activeCar)}`}>
          <TileGrid>
            <NavTile icon={Wrench} label="טיפול" detail="או תיקון" onPress={() => go(`/car/${activeCar.id}/service-edit`)} />
            <NavTile icon={Shield} label="ביטוח" detail="פוליסה" onPress={() => go(`/car/${activeCar.id}/insurance-edit`)} />
            <NavTile icon={FilePlus2} label="מסמך" detail="סריקה או תמונה" onPress={() => setSheet('document')} />
            <NavTile icon={Fuel} label="הוצאה" detail={/חשמל/.test(activeCar.fuelType ?? '') ? 'טעינה, חניה…' : 'דלק, חניה…'} onPress={() => setSheet('expense')} />
            <NavTile icon={Gauge} label="קילומטראז׳" detail="קריאה חדשה" onPress={() => setSheet('odometer')} />
            <NavTile icon={BellPlus} label="תזכורת" detail="משלכם" onPress={() => setSheet('reminder')} />
          </TileGrid>
          <ListItem icon={CarFront} title="רכב נוסף" onPress={() => go('/car/new')} />
        </Sheet>
      )}
      {sheet === 'expense' && activeCar && <ExpenseSheet car={activeCar} onClose={() => setSheet(null)} />}
      {editingExpense && activeCar && (
        <ExpenseSheet key={editingExpense.id} car={activeCar} expense={editingExpense} onClose={() => setEditingExpense(null)} />
      )}
      {sheet === 'odometer' && activeCar && <OdometerSheet car={activeCar} onClose={() => setSheet(null)} />}
      {sheet === 'expenses' && activeCar && (
        <ExpensesSheet car={activeCar} services={services} insurances={insurances} expenses={expenses} onClose={() => setSheet(null)} />
      )}
      {sheet === 'document' && activeCar && <DocumentSheet carId={activeCar.id} onClose={() => setSheet(null)} />}
      <NotifyPrompt enabled={cars.length > 0 && sheet === null && !justUpdatedTo} />
      {justUpdatedTo && whatsNew.length > 0 && <WhatsNewSheet version={justUpdatedTo} notes={whatsNew} onClose={dismissJustUpdated} />}
      {opener.sheet}
      {recordActionsSheet}
      {sheet === 'reminder' && <ReminderSheet cars={cars} defaultCarId={activeCar?.id} onClose={() => setSheet(null)} />}
    </Screen>
  )

  function go(href: string) {
    setSheet(null)
    router.push(href as never)
  }
}

/** The test as a quiet line: a status dot and how long is left. Opens the test sheet. */
function TestLine({ testExpiry, onPress }: { testExpiry?: string; onPress: () => void }) {
  const tone = dueStatus(testExpiry)
  const text = testExpiry ? `טסט · ${dueLabel(testExpiry)}` : 'טסט — להוספה'
  return (
    <Touchable feedback="scale" onPress={onPress} accessibilityRole="button" accessibilityLabel={text} style={styles.line}>
      <StatusDot tone={tone} />
      <Text variant="label" tone={tone === 'danger' ? 'danger' : 'onSurfaceVariant'} numberOfLines={1}>
        {text}
      </Text>
    </Touchable>
  )
}

/** The last odometer reading and how long ago. Opens a new reading. */
function OdometerLine({ reading, onPress }: { reading: Reading | null; onPress: () => void }) {
  const { colors } = useTheme()
  const text = reading ? `${formatNumber(reading.km)} ק״מ · ${agoLabel(reading.date)}` : 'קילומטראז׳ — להוספה'
  return (
    <Touchable feedback="scale" onPress={onPress} accessibilityRole="button" accessibilityLabel={text} style={styles.line}>
      <Gauge size={icon.sm} color={colors.muted} strokeWidth={2} />
      <Text variant="label" tone="onSurfaceVariant" numberOfLines={1}>
        {text}
      </Text>
    </Touchable>
  )
}

function HomeSkeleton() {
  return (
    <View style={styles.skeleton}>
      <Skeleton height={170} radius={radius.card} />
      <Skeleton height={44} radius={radius.full} />
      {[0, 1].map((r) => (
        <View key={r} style={styles.stats}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.flex}>
              <Skeleton height={96} radius={radius.card} />
            </View>
          ))}
        </View>
      ))}
    </View>
  )
}

function Banner({
  icon: Icon,
  tone,
  text,
  onDismiss,
}: {
  icon: LucideIcon
  tone: 'success' | 'danger'
  text: string
  onDismiss?: () => void
}) {
  const { colors } = useTheme()
  return (
    <View style={[styles.banner, { backgroundColor: tone === 'success' ? colors.successContainer : colors.dangerContainer }]}>
      <Icon size={20} color={colors[tone]} strokeWidth={2.2} />
      <Text variant="label" tone={tone} style={styles.flex}>
        {text}
      </Text>
      {onDismiss && (
        <Touchable borderless onPress={onDismiss} accessibilityLabel="סגירה" style={styles.bannerClose}>
          <X size={18} color={colors[tone]} />
        </Touchable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  pad: {
    padding: space.lg,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginEnd: space.xs,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  plateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingTop: space.sm,
  },
  all: {
    minHeight: 32,
    paddingHorizontal: space.sm,
    justifyContent: 'center',
  },
  lines: {
    flex: 1,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 32,
  },
  stats: {
    flexDirection: 'row',
    gap: space.sm,
  },
  skeleton: {
    gap: space.lg,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderRadius: radius.field,
    paddingStart: space.lg,
    paddingEnd: space.xs,
    minHeight: 52,
  },
  bannerClose: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
