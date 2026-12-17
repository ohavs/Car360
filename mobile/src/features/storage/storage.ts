import { getAuth } from '@react-native-firebase/auth'
import { getFirestore, waitForPendingWrites } from '@react-native-firebase/firestore'
import CarStorage, { type CompactResult, type StorageFolder, type StorageReport } from '../../../modules/app-storage'
import { formatBytes } from '../../lib/format'
import { installedVersion } from '../updates/releases'

export type { CompactResult, StorageFolder, StorageReport }

export const measureStorage = () => CarStorage.report()

/** The same bar the launch uses: big enough, a quarter of it empty pages, and
 *  data small enough to rewrite through memory (see Compaction.kt). */
export function worthCompacting(report: StorageReport): boolean {
  const live = report.offlineCopyLive
  if (live === null || live > 256 * 1024 * 1024) return false
  return report.offlineCopy >= 64 * 1024 * 1024 && report.offlineCopy - live >= report.offlineCopy / 4
}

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
  return tree(report, (f) => f.bytes >= Math.max(1024 * 1024, total * 0.01), 4)
}

/** `folders` (sorted by size) as a tree: each entry followed by its children. */
function tree(report: StorageReport, keep: (f: StorageFolder) => boolean, perParent = Infinity): StorageFolder[] {
  const out: StorageFolder[] = []
  const add = (parent: StorageFolder) => {
    out.push(parent)
    report.folders
      .filter((f) => f.depth === parent.depth + 1 && f.path.startsWith(`${parent.path}/`) && keep(f))
      .slice(0, perParent)
      .forEach(add)
  }
  report.folders.filter((f) => f.depth === 1 && keep(f)).forEach(add)
  return out
}

/** Whether the server has confirmed every change made on this phone. */
export type CloudState = 'checking' | 'synced' | 'waiting'

/** 'synced' once the server confirms every change made so far, 'waiting' if it hasn't within `ms`. */
export function checkCloud(ms = 10_000): Promise<Exclude<CloudState, 'checking'>> {
  return Promise.race([
    waitForPendingWrites(getFirestore()).then(() => 'synced' as const),
    new Promise<'waiting'>((resolve) => setTimeout(() => resolve('waiting'), ms)),
  ]).catch(() => 'waiting' as const)
}

const CLOUD_TEXT: Record<CloudState, string> = {
  checking: 'still checking',
  synced: 'every change on this phone is confirmed',
  waiting: 'changes still waiting after 10s',
}

/** The whole report as plain text, to paste into a message. */
export function storageText(report: StorageReport, cloud?: CloudState): string {
  const lines = [`Car360 ${installedVersion.name} (${installedVersion.code}) — storage`]
  if (report.system) {
    const s = report.system
    lines.push(`Android: app ${formatBytes(s.app)} · data ${formatBytes(s.data)} · cache ${formatBytes(s.cache)}`)
  }
  const live = report.offlineCopyLive === null ? '' : ` (data ${formatBytes(report.offlineCopyLive)})`
  lines.push(`scanned ${formatBytes(report.scanned)} · offline copy ${formatBytes(report.offlineCopy)}${live}`)
  const last = report.lastCompaction
  if (last) lines.push(`last compaction ${new Date(last.at).toISOString()}: ${formatBytes(last.before)} → ${formatBytes(last.after)}`)
  lines.push('')
  for (const f of tree(report, () => true)) {
    lines.push(`${'  '.repeat(f.depth - 1)}${f.path}${f.dir ? '/' : ''}  ${formatBytes(f.bytes)}${f.dir ? ` · ${f.files} files` : ''}`)
  }
  lines.push('', 'largest files:')
  for (const f of report.largest) lines.push(`  ${f.path}  ${formatBytes(f.bytes)}`)
  // the queues below are per account: which one is signed in now
  const uid = getAuth().currentUser?.uid
  lines.push('', `signed in: ${uid ? `${uid.slice(0, 6)}…` : 'nobody'}`)
  if (cloud) lines.push(`cloud: ${CLOUD_TEXT[cloud]}`)
  if (report.repair) lines.push('', `${new Date(report.repair.at).toISOString()} ${report.repair.text}`)
  if (report.anatomy) lines.push('', `offline copy, as of ${new Date(report.anatomy.at).toISOString()}:`, report.anatomy.text)
  lines.push('', report.firestoreLog.length ? 'Firestore log, this run:' : 'Firestore log, this run: nothing')
  for (const line of report.firestoreLog) lines.push(`  ${line}`)
  return lines.join('\n')
}

let launched: Promise<CompactResult> | null = null

/**
 * First thing at launch, before anything touches Firestore: gives the offline
 * copy's empty pages back to the phone when there are many. Nothing in it is
 * removed. Once per run of the app; later calls get the same answer.
 */
export function compactOnLaunch(): Promise<CompactResult> {
  launched ??= CarStorage.compactOfflineCopy()
  return launched
}

/** "Compact now": restarts the app, whose launch compacts the copy. */
export const restartAndCompact = () => CarStorage.restartAndCompact()
