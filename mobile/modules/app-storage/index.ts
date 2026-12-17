import { requireNativeModule } from 'expo'

export interface StorageFolder {
  /** relative to the app's folder; `sd/…`, `de/…`, `media/…` for the other places Android counts */
  path: string
  bytes: number
  files: number
  dir: boolean
  /** 1 = a top-level folder */
  depth: number
}

export interface StorageReport {
  /** the numbers Android's Settings screen shows (null if the phone won't say) */
  system: { app: number; data: number; cache: number } | null
  /** everything the walk found, in all the app's folders */
  scanned: number
  /** Firestore's offline copy, on disk */
  offlineCopy: number
  /** how much of it is data (the rest is empty pages); null if unreadable */
  offlineCopyLive: number | null
  lastCompaction: { at: number; before: number; after: number } | null
  /** what fills the offline copy — above all the queue of writes the server has
   *  not confirmed — taken at each launch while it is big */
  anatomy: { at: number; text: string } | null
  /** the last repair of a write queue flooded by the old token loop (or why it was not done) */
  repair: { at: number; text: string } | null
  /** Firestore's warnings in this run of the app (why its streams close), repeats folded */
  firestoreLog: string[]
  /** largest first; folders and files down to depth 3, 256KB and up */
  folders: StorageFolder[]
  largest: { path: string; bytes: number }[]
}

export type CompactResult =
  /** `repaired`: the queue of unconfirmed writes was rebuilt without the token loop's repeats */
  | { before: number; after: number; repaired?: boolean }
  | { skipped: 'large' | 'space'; live: number }
  | null

declare class CarStorageModule {
  /** Walks every folder the app owns. Takes a moment on a full phone. */
  report(): Promise<StorageReport>
  /** Shrinks Firestore's offline copy to its data. Only the first call in a
   *  process does anything — it has to come before Firestore opens the copy. */
  compactOfflineCopy(): Promise<CompactResult>
  /** Restarts the app; the launch compacts the offline copy. */
  restartAndCompact(): void
}

export default requireNativeModule<CarStorageModule>('CarStorage')
