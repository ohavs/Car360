import { useRouter } from 'expo-router'
import { useState } from 'react'
import { BarChart3, Car as CarIcon, Eye, FileText, Pencil, Share2, Users, Wrench } from 'lucide-react-native'
import { Linking, StyleSheet, View } from 'react-native'
import { carDisplayName } from '@shared/reminders'
import { dueLabel, dueStatus, formatDate } from '@shared/utils'
import { useGarage } from '../../../data/CarsProvider'
import { TestSheet } from '../../../features/cars/TestSheet'
import { ShareSheet } from '../../../features/share/ShareSheet'
import { useCarParam } from '../../../features/cars/useCarParam'
import { space } from '../../../theme/tokens'
import { AppBar, CarImage, EmptyState, FieldGroup, IconButton, InfoRow, ListItem, NavTile, Plate, Screen, StatusChip, TileGrid } from '../../../ui'

export default function CarDetailsScreen() {
  const { car, loading } = useCarParam()
  const router = useRouter()
  const { roleOf } = useGarage()
  const [dateSheet, setDateSheet] = useState<'test' | 'license' | null>(null)
  const [sharing, setSharing] = useState(false)
  if (!car) {
    return (
      <Screen header={<AppBar title="פרטי הרכב" back />}>
        {!loading && <EmptyState icon={CarIcon} title="הרכב לא נמצא" subtitle="ייתכן שהוא נמחק או שהשיתוף בוטל" />}
      </Screen>
    )
  }

  const role = roleOf(car)

  const specs = [
    car.make && { title: 'יצרן ודגם', value: `${car.make} ${car.model}`.trim() },
    car.year && { title: 'שנת ייצור', value: String(car.year) },
    car.color && { title: 'צבע', value: car.color },
    car.fuelType && { title: 'סוג דלק', value: car.fuelType },
    car.vin && { title: 'מספר שלדה', value: car.vin, ltr: true },
  ].filter(Boolean) as { title: string; value: string; ltr?: boolean }[]

  return (
    <Screen
      header={
        <AppBar
          title={carDisplayName(car)}
          back
          actions={
            role !== 'view' ? <IconButton icon={Pencil} label="עריכת פרטי הרכב" onPress={() => router.push(`/car/${car.id}/edit`)} /> : undefined
          }
        />
      }
    >
      {car.imageUrl ? <CarImage uri={car.imageUrl} kind={car.imageKind} height={180} /> : null}
      <View style={styles.plate}>
        <Plate plate={car.plate} size="large" />
      </View>

      {role !== 'owner' && (
        <FieldGroup>
          <ListItem
            icon={role === 'view' ? Eye : Users}
            title={role === 'view' ? 'משותף איתך לצפייה בלבד' : 'משותף איתך לעריכה'}
            subtitle={car.ownerEmail ? `הבעלים: ${car.ownerEmail}` : undefined}
            onPress={() => setSharing(true)}
          />
        </FieldGroup>
      )}

      {/* everything about this car, one tap away */}
      <TileGrid columns={4}>
        <NavTile icon={Wrench} label="טיפולים" onPress={() => router.push(`/car/${car.id}/services`)} />
        <NavTile icon={FileText} label="מסמכים" onPress={() => router.push(`/car/${car.id}/documents`)} />
        <NavTile icon={BarChart3} label="הוצאות" onPress={() => router.push(`/car/${car.id}/expenses`)} />
        <NavTile icon={Share2} label="שיתוף" onPress={() => setSharing(true)} />
      </TileGrid>

      <FieldGroup title="תוקף">
        <InfoRow
          label="טסט"
          value={car.testExpiry ? formatDate(car.testExpiry) : 'לא הוזן'}
          trailing={car.testExpiry ? <StatusChip tone={dueStatus(car.testExpiry)} label={dueLabel(car.testExpiry)} /> : undefined}
          onPress={() => setDateSheet('test')}
        />
        <InfoRow
          label="רישיון רכב"
          value={car.licenseExpiry ? formatDate(car.licenseExpiry) : 'לא הוזן'}
          trailing={car.licenseExpiry ? <StatusChip tone={dueStatus(car.licenseExpiry)} label={dueLabel(car.licenseExpiry)} /> : undefined}
          onPress={() => setDateSheet('license')}
        />
      </FieldGroup>

      {specs.length > 0 && (
        <FieldGroup title="מפרט">
          {specs.map((s) => (
            <InfoRow key={s.title} label={s.title} value={s.value} ltr={s.ltr} />
          ))}
        </FieldGroup>
      )}

      {car.blocks.length > 0 && (
        <FieldGroup title="פרטים נוספים">
          {car.blocks.map((b) => (
            <InfoRow
              key={b.id}
              label={b.title}
              value={(b.type === 'date' ? formatDate(b.value) : b.value) || '—'}
              ltr={b.type === 'phone' || b.type === 'link' || b.type === 'number'}
              trailing={b.type === 'date' && b.value ? <StatusChip tone={dueStatus(b.value)} label={dueLabel(b.value)} /> : undefined}
              onPress={
                b.type === 'phone' && b.value
                  ? () => void Linking.openURL(`tel:${b.value}`)
                  : b.type === 'link' && b.value
                    ? () => void Linking.openURL(b.value)
                    : undefined
              }
            />
          ))}
        </FieldGroup>
      )}

      {car.notes ? (
        <FieldGroup>
          <InfoRow block label="הערות" value={car.notes} />
        </FieldGroup>
      ) : null}
      {sharing && <ShareSheet car={car} onClose={() => setSharing(false)} />}
      {dateSheet && <TestSheet car={car} kind={dateSheet} onClose={() => setDateSheet(null)} />}
    </Screen>
  )
}

const styles = StyleSheet.create({
  plate: {
    alignItems: 'center',
    paddingVertical: space.sm,
  },
})
