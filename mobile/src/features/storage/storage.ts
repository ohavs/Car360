import { doc, getDocFromServer, getFirestore, waitForPendingWrites } from '@react-native-firebase/firestore'
import CarStorage, { type StorageFolder, type StorageReport } from '../../../modules/app-storage'
import { formatBytes } from '../../lib/format'
import { installedVersion } from '../updates/releases'

export type { StorageFolder, StorageReport }

export const measureStorage = () => CarStorage.report()

/** Above this the offline copy is worth rebuilding: a fresh one is a few MB. */
export const OFFLINE_COPY_WORTH_REBUILDING = 50 * 1024 * 1024

const LABELS: [RegExp, string][] = [
  [/^databases\/firestore\./, 'העותק המקומי של הנתונים'],
  [/^databases$/, 'מסדי נתונים'],
  [/^files\/pending-uploads$/, 'תמונות שממתינות להעלאה'],
  [/^files\/SQLite$/, 'העדפות שמורות'],
  [/^files$/, 'קבצי האפליקציה'],
  [/^cache\/updates$/, 'הורדת עדכון'],
  [/^cache\/image_manager_disk_cache$/, 'תמונות שנשמרו לתצוגה מהירה'],
  [/^cache$/, 'קבצים זמניים'],
  [/^code_cache$/, 'קוד מוכן מראש'],
  [/^app_webview$/, 'רכיב הדפדפן (הפקת PDF)'],
  [/^shared_prefs$/, 'הגדרות מערכת'],
  [/^no_backup$/, 'שירותי Google'],
  [/^sd$/, 'אחסון חיצוני'],
  [/^de$/, 'נתוני הפעלה'],
  [/^media$/, 'מדיה'],
  [/^obb$/, 'קבצי הרחבה'],
]

/** A Hebrew name for a folder we know, null for one we don't (the path says it). */
export function storageLabel(path: string): string | null {
  return LABELS.find(([re]) => re.test(path))?.[1] ?? null
}

/**
 * The folders worth showing, as a tree in reading order: the top-level ones
 * largest first, each followed by its own big sub-folders.
 */
export function visibleFolders(report: StorageReport): StorageFolder[] {
  const total = Math.max(report.scanned, 1)
  const big = (f: StorageFolder) => f.bytes >= Math.max(1024 * 1024, total * 0.01)
  const out: StorageFolder[] = []
  const add = (parent: StorageFolder) => {
    out.push(parent)
    report.folders
      .filter((f) => f.depth === parent.depth + 1 && f.path.startsWith(`${parent.path}/`) && big(f))
      .slice(0, 4)
      .forEach(add)
  }
  report.folders.filter((f) => f.depth === 1 && big(f)).forEach(add)
  return out
}

/** The whole report as plain text, to paste into a message. */
export function storageText(report: StorageReport): string {
  const lines = [`Car360 ${installedVersion.name} (${installedVersion.code}) — storage`]
  if (report.system) {
    const s = report.system
    lines.push(`Android: app ${formatBytes(s.app)} · data ${formatBytes(s.data)} · cache ${formatBytes(s.cache)}`)
  }
  lines.push(`scanned ${formatBytes(report.scanned)} · offline copy ${formatBytes(report.offlineCopy)}`, '')
  for (const f of report.folders) {
    lines.push(`${'  '.repeat(f.depth - 1)}${f.path}${f.dir ? '/' : ''}  ${formatBytes(f.bytes)}${f.dir ? ` · ${f.files} files` : ''}`)
  }
  lines.push('', 'largest files:')
  for (const f of report.largest) lines.push(`  ${f.path}  ${formatBytes(f.bytes)}`)
  return lines.join('\n')
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([promise, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))])
}

export type RebuildBlocker = 'offline' | 'unsynced'

/**
 * The offline copy only holds one thing the cloud doesn't: changes made on
 * this phone that haven't been sent yet. So it's rebuilt only when the
 * server answers right now and has confirmed every one of them.
 */
export async function rebuildBlocker(uid: string): Promise<RebuildBlocker | null> {
  const db = getFirestore()
  try {
    await withTimeout(getDocFromServer(doc(db, 'users', uid)), 10_000)
  } catch {
    return 'offline'
  }
  try {
    await withTimeout(waitForPendingWrites(db), 20_000)
  } catch {
    return 'unsynced'
  }
  return null
}

/** Stops the app, deletes the offline copy and starts the app again. */
export const rebuildOfflineCopy = () => CarStorage.rebuildOfflineCopy()

/** After a rebuild: how much it freed, once. */
export const consumeRebuildResult = () => CarStorage.consumeRebuildResult()
