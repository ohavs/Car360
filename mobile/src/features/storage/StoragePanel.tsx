import * as Clipboard from 'expo-clipboard'
import { Copy, DatabaseZap, HardDrive, RefreshCw } from 'lucide-react-native'
import { useCallback, useEffect, useState } from 'react'
import { InteractionManager, StyleSheet, View } from 'react-native'
import { formatBytes } from '../../lib/format'
import { recordCrash } from '../../lib/crashLog'
import { useTheme } from '../../theme/ThemeProvider'
import { radius, space } from '../../theme/tokens'
import { Button, Card, ConfirmDialog, ProgressBar, Spinner, Text, useSnackbar } from '../../ui'
import { useAuth } from '../auth/AuthProvider'
import {
  measureStorage,
  OFFLINE_COPY_WORTH_REBUILDING,
  rebuildBlocker,
  rebuildOfflineCopy,
  storageLabel,
  storageText,
  visibleFolders,
  type StorageReport,
} from './storage'

/**
 * Settings → "Storage": what Android counts as Car360's data, folder by
 * folder, and the one safe way to give space back: rebuilding the offline
 * copy from the cloud (only once every change on this phone was sent).
 */
export function StoragePanel() {
  const { colors } = useTheme()
  const { user } = useAuth()
  const snack = useSnackbar()
  const [report, setReport] = useState<StorageReport | null>(null)
  const [measuring, setMeasuring] = useState(true)
  const [confirm, setConfirm] = useState(false)
  const [checking, setChecking] = useState(false)

  const measure = useCallback(() => {
    setMeasuring(true)
    measureStorage()
      .then(setReport)
      .catch((e: unknown) => {
        recordCrash(e, false)
        snack('המדידה נכשלה — נסו שוב', { tone: 'error' })
      })
      .finally(() => setMeasuring(false))
  }, [snack])

  useEffect(() => {
    // after the screen has settled: on a full phone the walk takes a moment
    const task = InteractionManager.runAfterInteractions(measure)
    return () => task.cancel()
  }, [measure])

  const rebuild = async () => {
    setConfirm(false)
    if (!user) return
    setChecking(true)
    try {
      const blocker = await rebuildBlocker(user.uid)
      if (blocker === 'offline') return snack('אין חיבור לשרת כרגע — התחברו לאינטרנט ונסו שוב', { tone: 'error' })
      if (blocker === 'unsynced') return snack('יש שינויים שעוד לא נשלחו לענן — המתינו לסנכרון ונסו שוב', { tone: 'error' })
      rebuildOfflineCopy()
    } catch (e) {
      recordCrash(e, false)
      snack('הפעולה נכשלה — שום דבר לא נמחק', { tone: 'error' })
    } finally {
      setChecking(false)
    }
  }

  const total = report ? Math.max(report.scanned, 1) : 1
  const bloated = (report?.offlineCopy ?? 0) >= OFFLINE_COPY_WORTH_REBUILDING

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={[styles.badge, { backgroundColor: colors.surfaceContainer }]}>
          <HardDrive size={20} color={colors.onSurface} strokeWidth={1.9} />
        </View>
        <View style={styles.headerText}>
          <Text variant="bodyStrong">המקום שהאפליקציה תופסת</Text>
          <Text variant="caption" tone="muted">
            {report?.system
              ? `לפי אנדרואיד: נתונים ${formatBytes(report.system.data)} · מטמון ${formatBytes(report.system.cache)} · אפליקציה ${formatBytes(report.system.app)}`
              : measuring
                ? 'מודד…'
                : 'נמדד בתיקיות של האפליקציה'}
          </Text>
        </View>
        {measuring && <Spinner />}
      </View>

      {report && (
        <View style={styles.rows}>
          {visibleFolders(report).map((f) => {
            const label = storageLabel(f.path)
            return (
              <View key={f.path} style={[styles.row, { paddingStart: (f.depth - 1) * space.lg }]}>
                <View style={styles.rowText}>
                  <View style={styles.rowTitle}>
                    <Text variant={f.depth === 1 ? 'label' : 'caption'} numberOfLines={1} style={styles.flex}>
                      {label ?? f.path.split('/').pop()}
                    </Text>
                    <Text variant="label" tone={f.depth === 1 ? 'onSurface' : 'onSurfaceVariant'}>
                      {formatBytes(f.bytes)}
                    </Text>
                  </View>
                  {label && (
                    <Text variant="caption" tone="muted" numberOfLines={1} style={styles.ltr}>
                      {f.path}
                    </Text>
                  )}
                </View>
                {f.depth === 1 && <ProgressBar value={f.bytes / total} />}
              </View>
            )
          })}
        </View>
      )}

      {report && bloated && (
        <View style={[styles.note, { backgroundColor: colors.warningContainer }]}>
          <DatabaseZap size={20} color={colors.warning} strokeWidth={2} />
          <Text variant="caption" tone="onSurface" style={styles.flex}>
            {`העותק המקומי של הנתונים (מה שמאפשר לעבוד בלי אינטרנט) תופס ${formatBytes(report.offlineCopy)}. הוא גדל בזמן שהתמונות נשמרו בתוך הרשומות, ואנדרואיד לא מקטין אותו מעצמו. בנייה מחדש מורידה אותו נקי מהענן — הנתונים עצמם לא נמחקים.`}
          </Text>
        </View>
      )}

      <View style={styles.actions}>
        {report && bloated && (
          <Button
            label={checking ? 'בודק שהכול נשלח לענן…' : 'בנייה מחדש של העותק המקומי'}
            icon={DatabaseZap}
            variant="brand"
            loading={checking}
            onPress={() => setConfirm(true)}
          />
        )}
        <Button label="מדידה מחדש" icon={RefreshCw} variant="tonal" disabled={measuring} onPress={measure} />
        {report && (
          <Button
            label="העתקת הפירוט"
            icon={Copy}
            variant="text"
            onPress={() => void Clipboard.setStringAsync(storageText(report)).then(() => snack('הפירוט הועתק', { tone: 'success' }))}
          />
        )}
      </View>

      <ConfirmDialog
        visible={confirm}
        title="לבנות מחדש את העותק המקומי?"
        message="קודם נבדק שכל השינויים בטלפון כבר נשלחו לענן. אחר כך האפליקציה תיסגר לרגע, תמחק את העותק הישן ותיפתח שוב — הנתונים ייטענו מהענן. שום רכב, טיפול או מסמך לא נמחק."
        confirmLabel="בנייה מחדש"
        onCancel={() => setConfirm(false)}
        onConfirm={() => void rebuild()}
      />
    </Card>
  )
}

const styles = StyleSheet.create({
  card: {
    gap: space.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  headerText: {
    flex: 1,
  },
  badge: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rows: {
    gap: space.md,
  },
  row: {
    gap: space.xs,
  },
  rowText: {
    gap: 2,
  },
  rowTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  flex: {
    flex: 1,
  },
  ltr: {
    writingDirection: 'ltr',
    textAlign: 'right',
  },
  note: {
    flexDirection: 'row',
    gap: space.sm,
    borderRadius: radius.field,
    padding: space.md,
  },
  actions: {
    gap: space.sm,
  },
})
