import { useRouter } from 'expo-router'
import { BellOff, BellRing, Stethoscope } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'
import { LEAD_OPTIONS, PREF_LABELS } from '@shared/notifyPrefs'
import { space } from '../../theme/tokens'
import { Card, FieldGroup, ListItem, SectionHeader, Text, TileStrip, TimeField } from '../../ui'
import { useNotifications } from './NotificationsProvider'

const OPTIONS = LEAD_OPTIONS.map((o) => ({ value: String(o.value), label: o.label }))

/** Settings: at what time, how far ahead per type (a strip of tiles each), and the check-up. */
export function NotificationsPanel() {
  const { permission, requestPermission, prefs, setPrefs, time, setTime, scheduledCount } = useNotifications()
  const router = useRouter()

  return (
    <View style={styles.root}>
      <SectionHeader title="התראות" />
      <Card padded={false}>
        {permission === 'granted' ? (
          <ListItem
            icon={BellRing}
            title="ההתראות פעילות"
            subtitle={scheduledCount ? `${scheduledCount} התראות מתוזמנות ב-60 הימים הקרובים` : 'אין כרגע התראות מתוזמנות'}
          />
        ) : (
          <ListItem
            icon={BellOff}
            tone="danger"
            title="ההתראות כבויות"
            subtitle="הקישו כדי לאפשר — אחרת לא נוכל להזכיר לכם"
            onPress={() => void (permission === 'denied' ? router.push('/notifications') : requestPermission())}
          />
        )}
        <ListItem
          icon={Stethoscope}
          title="בדיקת התראות"
          subtitle="למה לא קיבלתי התראה? בדיקה ותיקון"
          onPress={() => router.push('/notifications')}
        />
      </Card>
      <FieldGroup title="מתי להתריע">
        <TimeField variant="row" label="שעת ההתראה" value={time} onChange={(t) => setTime(t || time)} />
        {PREF_LABELS.map(({ key, label }) => (
          <View key={key} style={styles.pref}>
            <Text variant="label" tone="onSurfaceVariant">
              {label}
            </Text>
            <TileStrip tiles={OPTIONS} selected={String(prefs[key])} onSelect={(v) => setPrefs({ ...prefs, [key]: Number(v) })} bleed={false} />
          </View>
        ))}
      </FieldGroup>
      <Text variant="caption" tone="muted">
        תזכורת עם שעה משלה תקפוץ בשעה שלה
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: space.md },
  pref: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm },
})
