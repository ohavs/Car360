import * as Clipboard from 'expo-clipboard'
import { useRouter } from 'expo-router'
import { Copy, Crown, Eye, FileDown, Link2, Link2Off, LogOut, PencilLine, RefreshCw, Send, UserMinus, UserPlus } from 'lucide-react-native'
import { useState } from 'react'
import { Share, StyleSheet, View } from 'react-native'
import { carDisplayName } from '@shared/reminders'
import type { Car } from '@shared/types'
import { shareRole, type CarRole } from '../../data/CarsProvider'
import { leaveShare, PUBLIC_BASE, publishPassport, setSharing, unpublishPassport } from '../../data/share'
import { useTheme } from '../../theme/ThemeProvider'
import { radius, space } from '../../theme/tokens'
import { ActionSheet, Button, ConfirmDialog, IconButton, ListItem, ModeSwitch, SectionHeader, Sheet, Text, TextField, useSnackbar } from '../../ui'
import { useAuth } from '../auth/AuthProvider'
import { sharePassportPdf } from './passportPdf'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Role = Exclude<CarRole, 'owner'>
const ROLE_LABEL: Record<Role, string> = { edit: 'עריכה', view: 'צפייה בלבד' }
const ROLE_OPTIONS = [
  { value: 'edit' as const, label: 'עריכה', icon: PencilLine },
  { value: 'view' as const, label: 'צפייה בלבד', icon: Eye },
]

/** Everything about sharing one car, in one sheet: the passport as a PDF, a
 *  public read-only link, and the people who share it with you — each either
 *  to edit or only to look. Someone it is shared with can leave it here. */
export function ShareSheet({ car, onClose }: { car: Car; onClose: () => void }) {
  const { user } = useAuth()
  const { colors } = useTheme()
  const snack = useSnackbar()
  const router = useRouter()
  const isOwner = car.ownerId === user?.uid
  const me = user?.email.toLowerCase() ?? ''
  const viewers = car.viewers ?? []
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('edit')
  const [emailError, setEmailError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'pdf' | 'link' | 'invite' | null>(null)
  const [person, setPerson] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [revoking, setRevoking] = useState(false)
  const url = car.publicToken ? `${PUBLIC_BASE}${car.publicToken}` : null
  const name = carDisplayName(car)
  // "ל" joins a Hebrew name directly, and a Latin one ("Tesla") with a hyphen
  const toName = /^[\u0590-\u05FF]/.test(name) ? `ל${name}` : `ל-${name}`

  const run = async (kind: 'pdf' | 'link' | 'invite', work: () => Promise<void>, failure: string) => {
    setBusy(kind)
    try {
      await work()
    } catch {
      snack(failure, { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const shareLink = (link: string) =>
    void Share.share({ message: `הדרכון של ${name} ב-Car360:\n${link}`, title: `דרכון רכב · ${name}` }).catch(() => {})

  const invite = () => {
    const normalized = email.trim().toLowerCase()
    if (!EMAIL.test(normalized)) return setEmailError('כתובת אימייל לא תקינה')
    if (car.sharedWith.includes(normalized) || normalized === me) return setEmailError('לכתובת הזו כבר יש גישה')
    void run(
      'invite',
      async () => {
        await setSharing(car, [...car.sharedWith, normalized], role === 'view' ? [...viewers, normalized] : viewers)
        setEmail('')
        snack(`${normalized} ${role === 'view' ? 'יכול/ה לצפות' : 'יכול/ה לצפות ולערוך'} ${toName}`, {
          tone: 'success',
          action: { label: 'שליחת הודעה', onPress: () => tell(normalized) },
        })
      },
      'השיתוף נכשל — בדקו את החיבור ונסו שוב',
    )
  }

  // the invitee isn't notified by the app: a message they can act on
  const tell = (to: string) =>
    void Share.share({
      message: `שיתפתי איתך את ${name} ב-Car360. נכנסים עם חשבון Google של ${to} והרכב כבר מחכה שם — באפליקציה או ב-${PUBLIC_BASE.replace(/\/p\/$/, '')}`,
    }).catch(() => {})

  const changeRole = (target: string, next: Role) => {
    if (shareRole(car, target) === next) return
    void run(
      'invite',
      async () => {
        await setSharing(car, car.sharedWith, next === 'view' ? [...viewers, target] : viewers.filter((e) => e !== target))
        snack(next === 'view' ? `${target} יכול/ה עכשיו רק לצפות` : `${target} יכול/ה עכשיו גם לערוך`, { tone: 'success' })
      },
      'השינוי נכשל — בדקו את החיבור ונסו שוב',
    )
  }

  return (
    <Sheet visible onClose={onClose} title={`שיתוף · ${name}`}>
      <ListItem
        icon={FileDown}
        title="דרכון רכב (PDF)"
        subtitle="כל הפרטים וההיסטוריה במסמך אחד — מצוין למכירה"
        trailing={busy === 'pdf' ? <Text tone="muted">מכין…</Text> : undefined}
        onPress={() => void run('pdf', () => sharePassportPdf(car), 'הכנת הקובץ נכשלה — נסו שוב')}
      />

      <SectionHeader title="קישור לצפייה" />
      <Text variant="caption" tone="muted">
        כל מי שמקבל את הקישור רואה את הדרכון לקריאה בלבד, בלי חשבון. בלי מסמכים ובלי פרטי קשר.
      </Text>
      {url ? (
        <>
          <View style={[styles.link, { backgroundColor: colors.surfaceContainer }]}>
            <Link2 size={18} color={colors.muted} />
            <Text variant="caption" numberOfLines={1} style={styles.url}>
              {url}
            </Text>
            <IconButton
              icon={Copy}
              label="העתקת הקישור"
              onPress={() => void Clipboard.setStringAsync(url).then(() => snack('הקישור הועתק', { tone: 'success' }))}
            />
          </View>
          <Button label="שליחת הקישור" icon={Send} onPress={() => shareLink(url)} />
          <View style={styles.row}>
            <Button
              label="עדכון לנתונים של היום"
              icon={RefreshCw}
              variant="outlined"
              loading={busy === 'link'}
              style={styles.flex}
              onPress={() =>
                void run('link', async () => {
                  await publishPassport(car)
                  snack('הקישור מציג עכשיו את הנתונים העדכניים', { tone: 'success' })
                }, 'העדכון נכשל — בדקו את החיבור ונסו שוב')
              }
            />
            <IconButton icon={Link2Off} label="ביטול הקישור" onPress={() => setRevoking(true)} />
          </View>
        </>
      ) : (
        <Button
          label="יצירת קישור ושליחה"
          icon={Link2}
          variant="tonal"
          loading={busy === 'link'}
          onPress={() =>
            void run('link', async () => {
              const token = await publishPassport(car)
              shareLink(`${PUBLIC_BASE}${token}`)
            }, 'יצירת הקישור נכשלה')
          }
        />
      )}

      <SectionHeader title="שיתוף עם אנשים" />
      <Text variant="caption" tone="muted">
        מי שמשותף רואה את הרכב אצלו באפליקציה ומקבל תזכורות. בעריכה הוא גם מוסיף ומשנה טיפולים, מסמכים והוצאות; בצפייה — רק מסתכל. נכנסים עם חשבון
        Google של הכתובת.
      </Text>
      <View>
        <ListItem icon={Crown} title={isOwner ? 'את/ה' : (car.ownerEmail ?? 'הבעלים')} subtitle="בעלים" />
        {car.sharedWith.map((e) => {
          const r = shareRole(car, e)
          return (
            <ListItem
              key={e}
              icon={r === 'view' ? Eye : PencilLine}
              title={e === me ? `${e} (את/ה)` : e}
              subtitle={ROLE_LABEL[r]}
              onPress={isOwner ? () => setPerson(e) : undefined}
              trailing={isOwner ? <IconButton icon={UserMinus} label={`הסרת ${e}`} onPress={() => setRemoving(e)} /> : undefined}
            />
          )
        })}
      </View>
      {isOwner ? (
        <>
          <TextField
            label="אימייל של מי לשתף"
            value={email}
            onChangeText={(t) => {
              setEmail(t)
              setEmailError(null)
            }}
            error={emailError}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            ltr
            onSubmitEditing={invite}
          />
          <ModeSwitch value={role} onChange={setRole} options={ROLE_OPTIONS} label="הרשאה" />
          <Button
            label={role === 'view' ? 'שיתוף לצפייה' : 'שיתוף לעריכה'}
            icon={UserPlus}
            variant="tonal"
            loading={busy === 'invite'}
            onPress={invite}
          />
        </>
      ) : (
        <>
          <Text variant="caption" tone="muted">
            {`הרכב משותף איתך ל${ROLE_LABEL[shareRole(car, me)]}. רק הבעלים מוסיף, מסיר או משנה הרשאות.`}
          </Text>
          <Button label="יציאה מהשיתוף" icon={LogOut} variant="outlined" onPress={() => setLeaving(true)} />
        </>
      )}

      {person && (
        <ActionSheet
          title={person}
          onClose={() => setPerson(null)}
          actions={[
            {
              icon: PencilLine,
              label: shareRole(car, person) === 'edit' ? 'עריכה · ההרשאה הנוכחית' : 'עריכה',
              subtitle: 'רואה, מוסיף ומשנה',
              onPress: () => changeRole(person, 'edit'),
            },
            {
              icon: Eye,
              label: shareRole(car, person) === 'view' ? 'צפייה בלבד · ההרשאה הנוכחית' : 'צפייה בלבד',
              subtitle: 'רואה הכול, לא משנה כלום',
              onPress: () => changeRole(person, 'view'),
            },
            { icon: UserMinus, label: 'הסרת השיתוף', destructive: true, onPress: () => setRemoving(person) },
          ]}
        />
      )}
      <ConfirmDialog
        visible={removing !== null}
        title="להסיר את השיתוף?"
        message={`ל-${removing ?? ''} לא תהיה יותר גישה ${toName}.`}
        confirmLabel="הסרה"
        destructive
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const e = removing
          setRemoving(null)
          if (e) void run('invite', () => setSharing(car, car.sharedWith.filter((x) => x !== e), viewers), 'ההסרה נכשלה')
        }}
      />
      <ConfirmDialog
        visible={leaving}
        title="לצאת מהשיתוף?"
        message={`${name} ייעלם מהרשימה שלך, עם התזכורות שלו. כדי לחזור צריך שהבעלים ישתף שוב.`}
        confirmLabel="יציאה"
        destructive
        onCancel={() => setLeaving(false)}
        onConfirm={() => {
          setLeaving(false)
          void run(
            'invite',
            async () => {
              await leaveShare(car, me)
              snack(`יצאת מהשיתוף של ${name}`, { tone: 'info' })
              onClose()
              if (router.canGoBack()) router.back()
            },
            'היציאה נכשלה — בדקו את החיבור ונסו שוב',
          )
        }}
      />
      <ConfirmDialog
        visible={revoking}
        title="לבטל את הקישור?"
        message="מי שקיבל אותו לא יוכל לפתוח אותו יותר. אפשר ליצור קישור חדש בכל עת."
        confirmLabel="ביטול הקישור"
        destructive
        onCancel={() => setRevoking(false)}
        onConfirm={() => {
          setRevoking(false)
          void run('link', async () => {
            await unpublishPassport(car)
            snack('הקישור בוטל', { tone: 'info' })
          }, 'הביטול נכשל')
        }}
      />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  flex: { flex: 1 },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.field, paddingStart: space.md },
  url: { flex: 1, writingDirection: 'ltr' },
})
