import { requireNativeModule } from 'expo'

declare class CarFilesModule {
  /** Copies a local file into the phone's Downloads folder under `name` and
   *  returns its content URI. Android 10+ only (rejects with ERR_UNSUPPORTED). */
  saveToDownloads(uri: string, name: string, mime: string): Promise<string>
  /** Opens a saved file in the app the user picked for `mime` (PDF viewer…). */
  open(uri: string, mime: string): Promise<void>
}

export default requireNativeModule<CarFilesModule>('CarFiles')
