import * as Clipboard from 'expo-clipboard'
import { Copy, DatabaseZap, HardDrive, RefreshCw } from 'lucide-react-native'
import { useCallback, useEffect, useState } from 'react'
import { InteractionManager, StyleSheet, View } from 'react-native'
import { formatBytes } from '../../lib/format'
import { recordCrash } from '../../lib/crashLog'
import { useTheme } from '../../theme/ThemeProvider'
import { radius, space } from '../../theme/tokens'
import { Button, Card, ConfirmDialog, ProgressBar, Spinner, Text, useSnackbar } from '../../ui'
import {
  checkCloud,
  measureStorage,
  restartAndCompact,
  storageLabel,
  storageText,
  visibleFolders,
  worthCompacting,
  type CloudState,
  type StorageReport,
} from './storage'

/**
 * Settings → "Storage": what Android counts as Car360's data, folder by
 * folder. The offline copy is compacted by itself at launch when it needs it;
 * "compact now" restarts the app to do it right away. Nothing is deleted.
 */
export function StoragePanel() {
  const { colors } = useTheme()
  const snack = useSnackbar()
  const [report, setReport] = useState<StorageReport | null>(null)
  const [measuring, setMeasuring] = useState(true)
  const [confirm, setConfirm] = useState(false)
  const [cloud, setCloud] = useState<CloudState>('checking')

  const measure = useCallback(() => {
    setMeasuring(true)
    setCloud('checking')
    void checkCloud().then(setCloud)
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

  const compactNow = () => {
    setConfirm(false)
    try {
      restartAndCompact()
    } catch (e) {
      recordCrash(e, false)
      snack('הפעולה נכשלה — נסו שוב', { tone: 'error' })
    }
  }

  const total = report ? Math.max(report.scanned, 1) : 1
  const bloated = report ? worthCompacting(report) : false
  const last = report?.lastCompaction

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

      {report && report.offlineCopyLive !== null && report.offlineCopy >= 1024 * 1024 && (
        <Text variant="caption" tone="muted">
          {`בעותק המקומי של הנתונים: ${formatBytes(report.offlineCopyLive)} מידע, ${formatBytes(Math.max(0, report.offlineCopy - report.offlineCopyLive))} מקום ריק`}
        </Text>
      )}

      {report?.anatomy && (
        <Text variant="caption" tone="muted">
          {`פירוט מה שבתוך העותק המקומי נלקח ב־${new Date(report.anatomy.at).toLocaleDateString('he-IL')} ונכלל ב״העתקת הפירוט״`}
        </Text>
      )}

      <Text variant="caption" tone={cloud === 'waiting' ? 'warning' : 'muted'}>
        {cloud === 'checking'
          ? 'בודק שכל השינויים מהטלפון הגיעו לענן…'
          : cloud === 'synced'
            ? 'כל השינויים מהטלפון נשמרו בענן'
            : 'יש שינויים מהטלפון שעוד לא הגיעו לענן'}
      </Text>

      {report?.repair && (
        <Text variant="caption" tone="muted">
          {report.repair.text.startsWith('write queue repaired')
            ? `תור השינויים סודר ב־${new Date(report.repair.at).toLocaleDateString('he-IL')}: נשארו השינויים שלכם, הוסרו מיליוני כפילויות של רישום ההתראות`
            : `תור השינויים לא סודר (${new Date(report.repair.at).toLocaleDateString('he-IL')}) — הפרטים ב״העתקת הפירוט״`}
        </Text>
      )}

      {last && (
        <Text variant="caption" tone="muted">
          {`דחיסה אחרונה: ${new Date(last.at).toLocaleDateString('he-IL')} · ${formatBytes(last.before)} ← ${formatBytes(last.after)}`}
        </Text>
      )}

      {report && bloated && (
        <View style={[styles.note, { backgroundColor: colors.warningContainer }]}>
          <DatabaseZap size={20} color={colors.warning} strokeWidth={2} />
          <Text variant="caption" tone="onSurface" style={styles.flex}>
            {'רוב העותק המקומי הוא מקום ריק: Firebase מוחק מה שלא צריך, אבל לא מקטין את הקובץ. האפליקציה דוחסת אותו בפתיחה הבאה — או עכשיו, בהפעלה מחדש. שום מידע לא נמחק.'}
          </Text>
        </View>
      )}

      <View style={styles.actions}>
        {report && bloated && (
          <Button label="דחיסה עכשיו" icon={DatabaseZap} variant="brand" onPress={() => setConfirm(true)} />
        )}
        <Button label="מדידה מחדש" icon={RefreshCw} variant="tonal" disabled={measuring} onPress={measure} />
        {report && (
          <Button
            label="העתקת הפירוט"
            icon={Copy}
            variant="text"
            onPress={() => void Clipboard.setStringAsync(storageText(report, cloud)).then(() => snack('הפירוט הועתק', { tone: 'success' }))}
          />
        )}
      </View>

      <ConfirmDialog
        visible={confirm}
        title="לדחוס עכשיו?"
        message="האפליקציה תיסגר לרגע ותיפתח מחדש, ובפתיחה תדחוס את העותק המקומי. המידע נשאר בדיוק כמו שהוא — כולל שינויים שעוד לא נשלחו לענן — ולא צריך אינטרנט."
        confirmLabel="דחיסה"
        onCancel={() => setConfirm(false)}
        onConfirm={compactNow}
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
