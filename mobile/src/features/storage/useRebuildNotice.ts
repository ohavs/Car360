import { useEffect } from 'react'
import { formatBytes } from '../../lib/format'
import { useSnackbar } from '../../ui'
import { consumeRebuildResult } from './storage'

/** The launch right after "rebuild the offline copy" says how much it freed. */
export function useRebuildNotice(ready: boolean) {
  const snack = useSnackbar()
  useEffect(() => {
    if (!ready) return
    const freed = consumeRebuildResult()
    if (freed !== null) snack(`העותק המקומי נבנה מחדש מהענן — התפנו ${formatBytes(freed)}`, { tone: 'success' })
  }, [ready, snack])
}
