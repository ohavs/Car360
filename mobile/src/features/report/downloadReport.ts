import { File, Paths } from 'expo-file-system'
import { printToFileAsync } from 'expo-print'
import { shareAsync } from 'expo-sharing'
import { formatPlate } from '@shared/utils'
import type { Insights } from '@shared/vehicleInsights'
import CarFiles from '../../../modules/file-export'

const PDF = 'application/pdf'

/** "סקודה OCTAVIA 2019.pdf": the car and its year, nothing a file manager chokes on. */
export function reportFileName(ins: Insights, plate: string): string {
  const car = ins.title === 'רכב' ? `דוח רכב ${formatPlate(plate)}` : [ins.title, ins.year].filter(Boolean).join(' ')
  const clean = car
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
  return `${clean || 'דוח רכב'}.pdf`
}

/** Renders the report and saves it in the phone's Downloads folder. Returns
 *  the saved file's URI (for "open"), or undefined when the phone is too old
 *  to save without a storage permission and the share sheet was used instead. */
export async function downloadReport(html: string, name: string): Promise<string | undefined> {
  const { uri } = await printToFileAsync({ html })
  const printed = new File(uri)
  try {
    return await CarFiles.saveToDownloads(uri, name, PDF)
  } catch (e) {
    if ((e as { code?: string }).code !== 'ERR_UNSUPPORTED') throw e
    // Android 9 and older: hand the file, under its proper name, to "Save to…"/Drive
    const named = new File(Paths.cache, name)
    if (named.exists) named.delete()
    printed.copySync(named)
    await shareAsync(named.uri, { mimeType: PDF, dialogTitle: name, UTI: 'com.adobe.pdf' })
    return undefined
  } finally {
    if (printed.exists) printed.delete()
  }
}

export const openDownloaded = (uri: string) => CarFiles.open(uri, PDF)
