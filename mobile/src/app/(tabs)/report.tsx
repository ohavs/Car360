import { useLocalSearchParams } from 'expo-router'
import { CarFront, Search } from 'lucide-react-native'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { carDisplayName } from '@shared/reminders'
import { formatPlate } from '@shared/utils'
import { buildVehicleReport, reportCache, type VehicleReport } from '@shared/vehicleReport'
import { useGarage } from '../../data/CarsProvider'
import { ReportBody } from '../../features/report/ReportBody'
import { readPref, writePref } from '../../lib/storage'
import { space } from '../../theme/tokens'
import { AppBar, Button, Card, Chip, PlateField, ProgressBar, Screen, Text, useSnackbar } from '../../ui'

// the discovered data.gov.il sources are cached on the device for a day
reportCache.get = (key) => readPref<string | null>(key, null)
reportCache.set = (key, value) => writePref(key, value)

/** What the report covers, before a plate is checked. */
const COVERS = [
  'ק״מ בטסט האחרון, וכמה הרכב נוסע בשנה',
  'כמה ידיים, ומי החזיק בו — פרטי, ליסינג, השכרה או סוחר',
  'ריקולים שלא תוקנו, ואיך מתקנים אותם',
  'שינויי מבנה, צבע וגפ״מ שנרשמו',
  'סטטוס רישום וטסט, מחיר כשהיה חדש, מפרט ומערכות בטיחות',
  'ואיפה בודקים תאונות, שעבודים וגניבה',
]

/** Checking a car before buying it: everything public about a plate, with
 *  what matters most first. Its own tab — it is about any car, not only ours. */
export default function ReportTab() {
  const params = useLocalSearchParams<{ plate?: string }>()
  const { cars } = useGarage()
  const snack = useSnackbar()
  const [plate, setPlate] = useState(params.plate ?? '')
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [report, setReport] = useState<VehicleReport | null>(null)
  const [recent, setRecent] = useState<string[]>(() => readPref<string[]>('recentReports', []))
  // the tab stays mounted: a new ?plate= (a link from elsewhere) runs again
  const ranFor = useRef<string | undefined>(undefined)

  const run = async (raw: string) => {
    const digits = raw.replace(/\D/g, '')
    if (digits.length < 5) return snack('הזינו מספר רישוי מלא', { tone: 'error' })
    setPlate(digits)
    setLoading(true)
    setReport(null)
    setProgress({ done: 0, total: 0 })
    try {
      const r = await buildVehicleReport(digits, (done, total) => setProgress({ done, total }))
      if (r.hits.length === 0) {
        snack('לא נמצאו רשומות למספר הזה', { tone: 'info' })
        return
      }
      setReport(r)
      const next = [r.plate, ...recent.filter((p) => p !== r.plate)].slice(0, 5)
      setRecent(next)
      writePref('recentReports', next)
    } catch {
      snack('הבדיקה נכשלה — בדקו את החיבור ונסו שוב', { tone: 'error' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (params.plate && ranFor.current !== params.plate) {
      ranFor.current = params.plate
      void run(params.plate)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.plate])

  const others = recent.filter((p) => !cars.some((c) => c.plate === p))

  return (
    <Screen header={<AppBar title="דוח רכב" subtitle="כל מה שידוע על רכב לפני שקונים אותו" />}>
      <Card style={styles.search}>
        <PlateField label="מספר רישוי" value={plate} onChangeText={setPlate} onSubmitEditing={() => void run(plate)} returnKeyType="search" />
        <Button label="בדיקה" icon={Search} loading={loading} onPress={() => void run(plate)} />
        {loading && progress.total > 0 && (
          <View style={styles.progress}>
            <ProgressBar value={progress.done / progress.total} />
            <Text variant="caption" tone="muted" align="center">
              בודק במאגרי משרד התחבורה… {progress.done}/{progress.total}
            </Text>
          </View>
        )}
        {!loading && (cars.length > 0 || others.length > 0) && (
          <View style={styles.chips}>
            {cars.map((c) => (
              <Chip key={c.id} label={carDisplayName(c)} icon={CarFront} onPress={() => void run(c.plate)} />
            ))}
            {others.map((p) => (
              <Chip key={p} label={formatPlate(p)} onPress={() => void run(p)} />
            ))}
          </View>
        )}
      </Card>

      {report && !loading ? (
        <ReportBody report={report} />
      ) : !loading ? (
        <Card style={styles.covers}>
          <Text variant="bodyStrong">מה בודקים כאן</Text>
          {COVERS.map((c) => (
            <Text key={c} variant="body" tone="onSurfaceVariant">
              • {c}
            </Text>
          ))}
          <Text variant="caption" tone="muted">
            הכול ממאגרי משרד התחבורה הפתוחים, בחינם ובלי הרשמה.
          </Text>
        </Card>
      ) : null}
    </Screen>
  )
}

const styles = StyleSheet.create({
  search: { gap: space.md },
  progress: { gap: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  covers: { gap: space.xs },
})
