import { FileText, Phone } from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { carDisplayName } from '@shared/reminders'
import type { CarDocument, InsuranceRecord } from '@shared/types'
import { dueLabel, dueStatus, formatDate } from '@shared/utils'
import { useLiveSub } from '../../../data/live'
import { useCarParam } from '../../../features/cars/useCarParam'
import { useTheme } from '../../../theme/ThemeProvider'
import { icon, radius, space } from '../../../theme/tokens'
import { AppBar, Button, FieldGroup, InfoRow, PhotoViewer, Plate, Screen, StatusChip, Text, Touchable } from '../../../ui'

const EMERGENCY = [
  { label: 'משטרה', num: '100' },
  { label: 'מד״א', num: '101' },
  { label: 'כבאות', num: '102' },
]

/** Everything needed in a hurry: plate, insurance, the licence photo, and
 *  one-tap emergency calls. */
export default function GloveboxScreen() {
  const { id, car } = useCarParam()
  const { colors } = useTheme()
  const insurances = useLiveSub<InsuranceRecord>(id, 'insurances')
  const documents = useLiveSub<CarDocument>(id, 'documents')
  const [viewing, setViewing] = useState<string[] | null>(null)

  const insurance = useMemo(
    () => [...insurances.items].sort((a, b) => (b.endDate ?? '').localeCompare(a.endDate ?? ''))[0],
    [insurances.items],
  )
  // what a police officer asks for: the licence and the insurance certificate
  const papers = documents.items.filter((d) => d.category === 'רישיון רכב' || d.category === 'ביטוח').map((d) => d.imageUrl)

  return (
    <Screen header={<AppBar title="תא הכפפות" subtitle={car ? carDisplayName(car) : undefined} back />}>
      {car && (
        <View style={styles.plate}>
          <Plate plate={car.plate} size="large" />
        </View>
      )}

      {papers.length > 0 && <Button label="הצגת רישיון וביטוח" icon={FileText} size="large" onPress={() => setViewing(papers)} />}

      {car && (car.testExpiry || car.vin) ? (
        <FieldGroup title="הרכב">
          {car.testExpiry ? (
            <InfoRow
              label="טסט"
              value={formatDate(car.testExpiry)}
              trailing={<StatusChip tone={dueStatus(car.testExpiry)} label={dueLabel(car.testExpiry)} />}
            />
          ) : null}
          {car.vin ? <InfoRow label="מספר שלדה" value={car.vin} ltr /> : null}
        </FieldGroup>
      ) : null}

      <FieldGroup title="ביטוח">
        {insurance ? (
          <>
            <InfoRow label="חברה" value={[insurance.company, insurance.kind].filter(Boolean).join(' · ')} />
            {insurance.policyNumber ? <InfoRow label="פוליסה" value={insurance.policyNumber} ltr /> : null}
            <InfoRow
              label="בתוקף עד"
              value={formatDate(insurance.endDate)}
              trailing={insurance.endDate ? <StatusChip tone={dueStatus(insurance.endDate)} label={dueLabel(insurance.endDate)} /> : undefined}
            />
            {insurance.agentPhone ? (
              <InfoRow
                label={insurance.agentName ? `סוכן · ${insurance.agentName}` : 'סוכן'}
                value={insurance.agentPhone}
                ltr
                trailing={<Phone size={icon.md} color={colors.onSurface} strokeWidth={2} />}
                onPress={() => void Linking.openURL(`tel:${insurance.agentPhone}`)}
              />
            ) : null}
          </>
        ) : (
          <InfoRow label="ביטוח" value="לא הוזן" />
        )}
      </FieldGroup>

      <Text variant="label" tone="onSurfaceVariant" style={styles.groupTitle}>
        חירום · חיוג מהיר
      </Text>
      <View style={styles.emergency}>
        {EMERGENCY.map((e) => (
          <Touchable
            key={e.num}
            large
            onPress={() => void Linking.openURL(`tel:${e.num}`)}
            accessibilityRole="button"
            accessibilityLabel={`חיוג ל${e.label}, ${e.num}`}
            style={[styles.sos, { backgroundColor: colors.dangerContainer }]}
          >
            <Text variant="headline" tone="danger">
              {e.num}
            </Text>
            <Text variant="label" tone="danger">
              {e.label}
            </Text>
          </Touchable>
        ))}
      </View>
      {viewing && <PhotoViewer photos={viewing} title="רישיון וביטוח" onClose={() => setViewing(null)} />}
    </Screen>
  )
}

const styles = StyleSheet.create({
  plate: { alignItems: 'center', paddingVertical: space.sm },
  groupTitle: { paddingHorizontal: space.xs, marginBottom: -space.sm },
  emergency: { flexDirection: 'row', gap: space.sm },
  sos: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: space.lg, borderRadius: radius.card },
})
