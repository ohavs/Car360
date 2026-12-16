import { Image } from 'expo-image'
import { useLocalSearchParams, useRouter } from 'expo-router'
import * as Clipboard from 'expo-clipboard'
import { Bug, CarFront, DatabaseBackup, LogOut, X } from 'lucide-react-native'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useGarage } from '../../data/CarsProvider'
import { shareBackup } from '../../data/backup'
import { liveStats } from '../../data/live'
import { photoMigrationDone } from '../../data/migratePhotos'
import { clearCrash, crashText, readCrash } from '../../lib/crashLog'
import { useAuth } from '../../features/auth/AuthProvider'
import { NotificationsPanel } from '../../features/notifications/NotificationsPanel'
import { AppearancePanel } from '../../features/settings/AppearancePanel'
import { StoragePanel } from '../../features/storage/StoragePanel'
import { UpdatePanel } from '../../features/updates/UpdatePanel'
import { useUpdates } from '../../features/updates/UpdateProvider'
import { useTheme } from '../../theme/ThemeProvider'
import { radius, space } from '../../theme/tokens'
import {
  AppBar,
  Card,
  CollapsibleSection,
  ConfirmDialog,
  IconButton,
  ListItem,
  Screen,
  Text,
  useSnackbar,
  type ScreenScroll,
} from '../../ui'

export default function SettingsScreen() {
  const { user, signOut } = useAuth()
  const { colors } = useTheme()
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const { cars } = useGarage()
  const snack = useSnackbar()
  const router = useRouter()
  const { hasUpdate } = useUpdates()
  const [backingUp, setBackingUp] = useState(false)
  // the last time the app went down, until it's been passed on or dismissed
  const [crash, setCrash] = useState(readCrash)
  // arriving from the "new version" card: glide down to the update section
  const { focus } = useLocalSearchParams<{ focus?: string }>()
  const scrollRef = useRef<ScreenScroll>(null)
  const [updateY, setUpdateY] = useState<number | null>(null)
  // each section's open/closed state, remembered per account
  const sk = (name: string) => `${user?.uid ?? 'anon'}:${name}`
  useEffect(() => {
    if (focus !== 'update' || updateY === null) return
    const t = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, updateY - space.lg), animated: true })
      router.setParams({ focus: undefined })
    }, 250)
    return () => clearTimeout(t)
  }, [focus, updateY, router])

  return (
    <Screen header={<AppBar title="הגדרות" />} scrollRef={scrollRef}>
      <CollapsibleSection title="חשבון" storeKey={sk('account')}>
        <Card padded={false}>
          <View style={styles.profile}>
            <View style={[styles.avatar, { backgroundColor: colors.surfaceContainer }]}>
              {user?.photoUrl ? (
                <Image source={user.photoUrl} style={styles.avatarImage} />
              ) : (
                <Text variant="title">{(user?.displayName ?? '?').slice(0, 1)}</Text>
              )}
            </View>
            <View style={styles.profileText}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {user?.displayName}
              </Text>
              <Text variant="caption" tone="muted" numberOfLines={1} style={styles.ltr}>
                {user?.email}
              </Text>
            </View>
          </View>
          <ListItem icon={LogOut} tone="danger" title="התנתקות" onPress={() => setConfirmSignOut(true)} />
        </Card>
      </CollapsibleSection>

      <CollapsibleSection title="התראות" storeKey={sk('notifications')}>
        <NotificationsPanel />
      </CollapsibleSection>

      <CollapsibleSection title="מראה" storeKey={sk('appearance')}>
        <AppearancePanel />
      </CollapsibleSection>

      <CollapsibleSection title="כלים ונתונים" storeKey={sk('tools')}>
        <Card padded={false}>
          <ListItem icon={CarFront} title="הרכבים שלי" subtitle="סדר, ארכיון לרכב שנמכר, מחיקה" onPress={() => router.push('/garage')} />
          <ListItem
            icon={DatabaseBackup}
            title="גיבוי הנתונים"
            subtitle={backingUp ? 'מכין את הקובץ…' : 'כל הרכבים וההיסטוריה בקובץ אחד, לשמירה בדרייב או במייל'}
            onPress={() => {
              if (backingUp) return
              setBackingUp(true)
              shareBackup(cars)
                .catch(() => snack('הגיבוי נכשל — בדקו את החיבור ונסו שוב', { tone: 'error' }))
                .finally(() => setBackingUp(false))
            }}
          />
          {crash && (
            <ListItem
              icon={Bug}
              tone="warning"
              title="פרטי התקלה האחרונה"
              subtitle={`${new Date(crash.at).toLocaleString('he-IL')} · גרסה ${crash.version} · הקישו להעתקה ושלחו לנו`}
              onPress={() => void Clipboard.setStringAsync(crashText(crash)).then(() => snack('פרטי התקלה הועתקו', { tone: 'success' }))}
              trailing={
                <IconButton
                  icon={X}
                  label="הסרה"
                  onPress={() => {
                    clearCrash()
                    setCrash(null)
                  }}
                />
              }
            />
          )}
        </Card>
      </CollapsibleSection>

      <CollapsibleSection title="אחסון בטלפון" storeKey={sk('storage')}>
        <StoragePanel />
      </CollapsibleSection>

      <View onLayout={(e) => setUpdateY(e.nativeEvent.layout.y)}>
        <CollapsibleSection title={hasUpdate ? 'עדכון זמין' : 'עדכונים'} storeKey={sk('updates')} forceOpen={focus === 'update'}>
          <UpdatePanel />
        </CollapsibleSection>
      </View>

      <Diagnostics uid={user?.uid} />

      <ConfirmDialog
        visible={confirmSignOut}
        title="להתנתק?"
        message="תמיד אפשר להתחבר שוב עם Google. הנתונים נשארים שמורים בחשבון."
        confirmLabel="התנתקות"
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={() => {
          setConfirmSignOut(false)
          void signOut()
        }}
      />
    </Screen>
  )
}

/** A quiet line for checking on a phone that the data layer behaves: how
 *  many live listeners are open and whether old inline photos were moved. */
function Diagnostics({ uid }: { uid?: string }) {
  const [stats] = useState(liveStats)
  const moved = uid ? photoMigrationDone(uid) : false
  return (
    <Text variant="caption" tone="muted" style={styles.diag}>
      {`${stats.listeners} מאזינים · ${stats.rows} רשומות בזיכרון · תמונות ${moved ? 'באחסון' : 'בהעברה'}`}
    </Text>
  )
}

const styles = StyleSheet.create({
  diag: { textAlign: 'center' },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    padding: space.lg,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  profileText: {
    flex: 1,
    gap: 2,
  },
  ltr: {
    writingDirection: 'ltr',
    textAlign: 'right',
  },
})
