import { collection, doc, getDocs, getFirestore, updateDoc } from '@react-native-firebase/firestore'
import { getDownloadURL, getStorage, putFile, ref } from '@react-native-firebase/storage'
import { File, Paths } from 'expo-file-system'
import type { Car } from '@shared/types'
import { recordCrash } from '../lib/crashLog'
import { readPref, writePref } from '../lib/storage'
import { compress, type ImageProfile } from './images'

/**
 * One-time cleanup of photos that live inside records.
 *
 * When Storage wasn't reachable, the web app (and early versions of this one)
 * kept each photo as a base64 data URL inside the Firestore document - up to
 * ~350KB a photo, and a PDF became up to eight of them. Every listener on the
 * collection then carried megabytes across the native bridge, which is what
 * made "services" and "insurance" slow to open, or not open at all.
 *
 * This moves each inline photo to Storage and writes back only the URL, and
 * gives every photo a real thumbnail (older records used the full image as
 * their thumbnail, so a 64px square downloaded a full page). It runs in the
 * background, record by record, and picks up where it stopped next launch.
 */
const DONE = 'photoMigration:v1'
const STORAGE_MISSING = ['storage/unauthorized', 'storage/bucket-not-found', 'storage/project-not-found', 'storage/unauthenticated']

class StorageUnavailable extends Error {}

const isInline = (u: string | undefined): u is string => Boolean(u?.startsWith('data:'))

/** A data: or https: image as a local file the compressor can read. */
async function toLocal(url: string): Promise<string> {
  const file = new File(Paths.cache, `car360-mig-${Date.now()}-${Math.random().toString(36).slice(2)}.img`)
  if (url.startsWith('data:')) {
    file.write(url.slice(url.indexOf(',') + 1), { encoding: 'base64' })
    return file.uri
  }
  return (await File.downloadFileAsync(url, file)).uri
}

async function upload(local: string, path: string, profile: ImageProfile): Promise<string> {
  const small = await compress(local, profile)
  try {
    const target = ref(getStorage(), path)
    await putFile(target, small.uri, { contentType: 'image/webp' })
    return await getDownloadURL(target)
  } catch (e) {
    if (STORAGE_MISSING.includes((e as { code?: string }).code ?? '')) throw new StorageUnavailable()
    throw e
  }
}

/** New photos/thumbs for one record, or null when it is already clean. */
async function fixPhotos(
  photos: string[],
  thumbs: string[] | undefined,
  dir: string,
  id: string,
): Promise<{ photos: string[]; thumbs: string[] } | null> {
  const now = Date.now()
  let changed = false
  const nextPhotos: string[] = []
  const nextThumbs: string[] = []
  for (let i = 0; i < photos.length; i++) {
    let photo = photos[i]
    let thumb = thumbs?.[i]
    const needsPhoto = isInline(photo)
    const needsThumb = !thumb || thumb === photo || isInline(thumb)
    if (needsPhoto || needsThumb) {
      const local = await toLocal(photo)
      if (needsPhoto) photo = await upload(local, `${dir}/${id}-${i}-${now}.webp`, 'document')
      if (needsThumb) thumb = await upload(local, `${dir}/${id}-${i}-${now}-thumb.webp`, 'thumb')
      changed = true
    }
    nextPhotos.push(photo)
    nextThumbs.push(thumb ?? photo)
  }
  return changed ? { photos: nextPhotos, thumbs: nextThumbs } : null
}

let running = false

export const photoMigrationDone = (uid: string) => readPref(`${DONE}:${uid}`, false)

export async function migratePhotos(uid: string, cars: Car[]): Promise<void> {
  const doneKey = `${DONE}:${uid}`
  if (running || readPref(doneKey, false)) return
  running = true
  const db = getFirestore()
  try {
    for (const car of cars) {
      if (isInline(car.imageUrl)) {
        const url = await upload(await toLocal(car.imageUrl), `cars/${car.id}/hero-${Date.now()}.webp`, 'hero')
        await updateDoc(doc(db, 'cars', car.id), { imageUrl: url })
      }
      for (const sub of ['services', 'insurances'] as const) {
        const snap = await getDocs(collection(db, 'cars', car.id, sub))
        for (const d of snap.docs) {
          const r = d.data() as { id: string; photos?: string[]; thumbs?: string[] }
          if (!r.photos?.length) continue
          const dir = `cars/${car.id}/${sub === 'services' ? 'services' : 'insurance'}`
          const fixed = await fixPhotos(r.photos, r.thumbs, dir, r.id)
          if (fixed) await updateDoc(d.ref, fixed)
        }
      }
      const docs = await getDocs(collection(db, 'cars', car.id, 'documents'))
      for (const d of docs.docs) {
        const r = d.data() as { id: string; imageUrl?: string; thumbUrl?: string }
        if (!r.imageUrl) continue
        const fixed = await fixPhotos([r.imageUrl], r.thumbUrl ? [r.thumbUrl] : undefined, `cars/${car.id}/documents`, r.id)
        if (fixed) await updateDoc(d.ref, { imageUrl: fixed.photos[0], thumbUrl: fixed.thumbs[0] })
      }
    }
    writePref(doneKey, true)
  } catch (e) {
    // offline, or Storage not set up: nothing is lost, the next launch tries
    // again. Only an unexpected failure is worth a crash-log line.
    if (!(e instanceof StorageUnavailable)) recordCrash(e, false)
  } finally {
    running = false
  }
}
