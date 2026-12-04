import { collection, getFirestore, onSnapshot } from '@react-native-firebase/firestore'
import { useCallback, useMemo, useRef, useSyncExternalStore } from 'react'

export type Sub = 'services' | 'insurances' | 'documents' | 'reminders' | 'expenses'

export interface Live<T> {
  items: T[]
  loading: boolean
  error: boolean
}

/**
 * One live listener per (car, collection), shared by every screen that reads
 * it.
 *
 * Before this each screen opened its own: the reminders, home, the list and
 * the editor each listened to the same services, and every listener carried
 * the whole collection across the native bridge on its own. Now the first
 * reader starts the listener, the rest read the same rows, and the last one
 * to leave stops it after a grace period - so going back and forth between
 * home and a list never pays for a new listener, and a screen that opens
 * reads the rows already in memory in its very first frame.
 */
interface Entry {
  snapshot: Live<unknown>
  refs: number
  unsub: (() => void) | null
  stopTimer: ReturnType<typeof setTimeout> | null
  listeners: Set<() => void>
}

/** how long a listener nobody reads stays open - covers a round trip to a list and back */
const LINGER_MS = 60_000

const LOADING: Live<never> = { items: [], loading: true, error: false }
const EMPTY: Live<never> = { items: [], loading: false, error: false }

const entries = new Map<string, Entry>()

/** Debug numbers for Settings: how much is being listened to right now. */
export function liveStats(): { listeners: number; rows: number } {
  let listeners = 0
  let rows = 0
  for (const e of entries.values()) {
    if (e.unsub) listeners++
    rows += e.snapshot.items.length
  }
  return { listeners, rows }
}

function entryFor(key: string): Entry {
  let e = entries.get(key)
  if (!e) {
    e = { snapshot: LOADING, refs: 0, unsub: null, stopTimer: null, listeners: new Set() }
    entries.set(key, e)
  }
  return e
}

function publish(e: Entry, next: Live<unknown>) {
  e.snapshot = next
  e.listeners.forEach((l) => l())
}

function start(key: string, e: Entry) {
  const [carId, sub] = key.split('/')
  e.unsub = onSnapshot(
    collection(getFirestore(), 'cars', carId, sub),
    (snap) => {
      // keep the identity of rows that did not change, so memoised rows and
      // derived lists don't rebuild over an edit to a single record
      const prev = new Map<string, unknown>()
      for (const item of e.snapshot.items) prev.set((item as { id: string }).id, item)
      const changed = new Set(snap.docChanges().map((c) => c.doc.id))
      const items = snap.docs.map((d) => (!changed.has(d.id) && prev.get(d.id)) || d.data())
      publish(e, { items, loading: false, error: false })
    },
    // a failing listener never leaves a screen on a skeleton: keep what we had
    () => publish(e, { items: e.snapshot.items, loading: false, error: true }),
  )
}

function retain(key: string): () => void {
  const e = entryFor(key)
  e.refs++
  if (e.stopTimer) {
    clearTimeout(e.stopTimer)
    e.stopTimer = null
  }
  if (!e.unsub) start(key, e)
  return () => {
    e.refs--
    if (e.refs > 0) return
    e.stopTimer = setTimeout(() => {
      e.stopTimer = null
      if (e.refs > 0) return
      e.unsub?.()
      e.unsub = null
      // the rows stay: the next reader renders them at once while the new
      // listener catches up
    }, LINGER_MS)
  }
}

function subscribeKey(key: string, onChange: () => void): () => void {
  const e = entryFor(key)
  e.listeners.add(onChange)
  const release = retain(key)
  return () => {
    e.listeners.delete(onChange)
    release()
  }
}

/** Live rows of cars/{carId}/{sub}, shared with every other reader. */
export function useLiveSub<T>(carId: string | null | undefined, sub: Sub): Live<T> {
  const key = carId ? `${carId}/${sub}` : null
  const subscribe = useCallback((cb: () => void) => (key ? subscribeKey(key, cb) : () => {}), [key])
  const get = useCallback(() => (key ? entryFor(key).snapshot : EMPTY), [key])
  return useSyncExternalStore(subscribe, get) as Live<T>
}

/** One record, read from the shared rows (no listener of its own). */
export function useLiveRecord<T extends { id: string }>(
  carId: string | null | undefined,
  sub: Sub,
  id: string | null | undefined,
): { record: T | undefined; loading: boolean } {
  const live = useLiveSub<T>(id ? carId : undefined, sub)
  const record = useMemo(() => (id ? live.items.find((r) => r.id === id) : undefined), [live.items, id])
  return { record, loading: live.loading }
}

/**
 * The same collections for many cars at once (reminders across the garage).
 * Returns rows by car, and a new object only when one of them changed.
 */
export function useLiveMany(carIds: string[], subs: readonly Sub[]): {
  byCar: Record<string, Partial<Record<Sub, unknown[]>>>
  loading: boolean
} {
  const keys = useMemo(() => carIds.flatMap((c) => subs.map((s) => `${c}/${s}`)), [carIds, subs])
  const subscribe = useCallback(
    (cb: () => void) => {
      const offs = keys.map((k) => subscribeKey(k, cb))
      return () => offs.forEach((off) => off())
    },
    [keys],
  )
  // the combined value is rebuilt only when one of its snapshots changed
  const cache = useRef<{ parts: Live<unknown>[]; value: ReturnType<typeof useLiveMany> } | null>(null)
  const get = useCallback(() => {
    const parts = keys.map((k) => entryFor(k).snapshot)
    const prev = cache.current
    if (prev && prev.parts.length === parts.length && prev.parts.every((p, i) => p === parts[i])) return prev.value
    const byCar: Record<string, Partial<Record<Sub, unknown[]>>> = {}
    let loading = false
    keys.forEach((k, i) => {
      const [car, sub] = k.split('/') as [string, Sub]
      if (parts[i].loading) loading = true
      ;(byCar[car] ??= {})[sub] = parts[i].items
    })
    const value = { byCar, loading }
    cache.current = { parts, value }
    return value
  }, [keys])
  return useSyncExternalStore(subscribe, get)
}
