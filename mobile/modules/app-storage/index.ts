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
  /** Firestore's offline copy */
  offlineCopy: number
  /** largest first; folders and files down to depth 3, 256KB and up */
  folders: StorageFolder[]
  largest: { path: string; bytes: number }[]
}

declare class CarStorageModule {
  /** Walks every folder the app owns. Takes a moment on a full phone. */
  report(): Promise<StorageReport>
  /** Stops the app, deletes Firestore's offline copy and starts the app again.
   *  Only after every local change has reached the server. */
  rebuildOfflineCopy(): void
  /** bytes the last rebuild freed, once; null otherwise */
  consumeRebuildResult(): number | null
}

export default requireNativeModule<CarStorageModule>('CarStorage')
