import { useEffect, useState, type ReactNode } from 'react'
import { recordCrash } from '../../lib/crashLog'
import { formatBytes } from '../../lib/format'
import { useSnackbar } from '../../ui'
import { compactOnLaunch } from './storage'

/** a freed amount worth telling about */
const NOTEWORTHY = 1024 * 1024

/**
 * Holds the app behind the splash until the launch has compacted Firestore's
 * offline copy (when it needs it), so nothing opens the copy while it is
 * being rewritten. Usually a file-size check that takes no time at all.
 */
export function OfflineCopyGate({ children }: { children: ReactNode }) {
  const snack = useSnackbar()
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    compactOnLaunch()
      .then((r) => {
        const freed = r && 'after' in r ? r.before - r.after : 0
        // said once the first screen is up, not behind the splash
        if (freed >= NOTEWORTHY) {
          const message =
            r && 'repaired' in r && r.repaired
              ? `תור השינויים בטלפון סודר — התפנו ${formatBytes(freed)}, והשינויים שלכם נשלחים לענן`
              : `העותק המקומי של הנתונים נדחס — התפנו ${formatBytes(freed)} בטלפון`
          timer = setTimeout(() => snack(message, { tone: 'success' }), 2500)
        }
      })
      // a failed compaction only means the copy stays as big as it was
      .catch((e: unknown) => recordCrash(e, false))
      .finally(() => setReady(true))
    return () => clearTimeout(timer)
  }, [snack])

  return ready ? children : null
}
