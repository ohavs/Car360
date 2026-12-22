/** Core domain model of Car360. Every entity is keyed by a string id and
 *  carries createdAt/updatedAt millis for sync & sorting. */

export type BlockType = 'text' | 'number' | 'date' | 'link' | 'phone'

/** A user-defined info block shown on the car card ("יד חופשית למשתמש"). */
export interface InfoBlock {
  id: string
  title: string
  type: BlockType
  value: string
  icon?: string
  /** date blocks can request a reminder before the date */
  remind?: boolean
}

export interface Car {
  id: string
  ownerId: string
  ownerEmail?: string
  /** display nickname, e.g. "האוטו של אוהב" */
  nickname?: string
  make: string
  model: string
  year?: number
  plate: string
  color?: string
  vin?: string
  fuelType?: string
  /** compressed image (data URL in local mode, download URL in Firebase mode) */
  imageUrl?: string
  /** how the image is shown: a cut-out car on a stage with a shadow
   *  (default), or a regular photo with its background */
  imageKind?: 'cutout' | 'photo'
  /** key dates surfaced on the quick-info row */
  testExpiry?: string // ISO yyyy-mm-dd
  licenseExpiry?: string
  /** latest known odometer reading (km) and when it was taken — kept up to
   *  date from services, fuel entries and manual updates */
  odometer?: number
  odometerAt?: string
  /** service every N km (e.g. 15000) — drives the km-based service reminder */
  serviceIntervalKm?: number
  notes?: string
  blocks: InfoBlock[]
  /** emails of users the car is shared with */
  sharedWith: string[]
  /** those of `sharedWith` who may only look (view-only); everyone else in
   *  `sharedWith` may edit. Enforced by the Firestore and Storage rules. */
  viewers?: string[]
  /** the car's document categories (the tabs of its documents screen), in
   *  order; unset = DEFAULT_DOCUMENT_CATEGORIES. "ביטוח" is a fixed tab of
   *  its own and is never stored here. */
  docCategories?: string[]
  /** position in the garage (the owner's order); falls back to createdAt */
  order?: number
  /** sold or no longer in use: kept with its history, out of reminders */
  archived?: boolean
  archivedAt?: string
  /** random token for a public, read-only passport link (owner-generated) */
  publicToken?: string
  createdAt: number
  updatedAt: number
}

/** A frozen, read-only snapshot of a car's passport, published under a random
 *  token so anyone with the link can view it without an account. */
export interface PublicPassport {
  token: string
  /** who published it — the only one allowed to update or revoke it */
  ownerId?: string
  car: {
    nickname?: string
    make: string
    model: string
    year?: number
    plate: string
    color?: string
    vin?: string
    fuelType?: string
    imageUrl?: string
    testExpiry?: string
  }
  services: ServiceRecord[]
  insurances: InsuranceRecord[]
  publishedAt: number
}

export interface ServiceRecord {
  id: string
  carId: string
  title: string
  date: string // ISO
  garage?: string
  odometer?: number
  cost?: number
  notes?: string
  /** compressed receipt/photos */
  photos: string[]
  /** small renditions of `photos`, index-aligned; optional for older records */
  thumbs?: string[]
  nextDueDate?: string
  createdAt: number
  updatedAt: number
}

export type InsuranceKind = 'חובה' | 'מקיף' | 'צד ג׳' | 'אחר'

export interface InsuranceRecord {
  id: string
  carId: string
  company: string
  kind: InsuranceKind
  policyNumber?: string
  startDate?: string
  endDate: string
  cost?: number
  agentName?: string
  agentPhone?: string
  notes?: string
  photos: string[]
  /** small renditions of `photos`, index-aligned; optional for older records */
  thumbs?: string[]
  /** anything the fixed fields above don't cover, named by the user */
  blocks?: InfoBlock[]
  createdAt: number
  updatedAt: number
}

/** A document's category: one of the car's own categories (editable by the
 *  user), "ביטוח", or '' when its category was deleted. */
export type DocumentCategory = string

/** The insurance category: a fixed tab that also holds the car's policies. */
export const INSURANCE_CATEGORY = 'ביטוח'

/** A new car's document categories (besides the fixed insurance tab). */
export const DEFAULT_DOCUMENT_CATEGORIES = ['רישיון רכב', 'טסט', 'קבלה', 'תמונה', 'אחר']

export interface CarDocument {
  id: string
  carId: string
  title: string
  category: DocumentCategory
  /** compressed image data URL / download URL */
  imageUrl: string
  /** small rendition for grids (Android app); falls back to imageUrl */
  thumbUrl?: string
  createdAt: number
  updatedAt: number
}

export type ExpenseCategory = 'דלק' | 'חניה' | 'כביש אגרה' | 'דוח' | 'שטיפה' | 'אחר'

/** Running costs beyond services and insurance: fuel/charging, parking, tolls,
 *  fines, washes. Fuel entries may carry the amount filled and the odometer,
 *  which give consumption and cost per km. */
export interface ExpenseRecord {
  id: string
  carId: string
  category: ExpenseCategory
  date: string // ISO
  amount: number
  /** litres — or kWh for an electric car */
  quantity?: number
  odometer?: number
  note?: string
  createdAt: number
  updatedAt: number
}

export interface CustomReminder {
  id: string
  carId: string
  title: string
  dueDate: string
  /** optional HH:MM */
  time?: string
  done: boolean
  /** when it was actually done (ISO date) — set with done */
  doneAt?: string
  createdAt: number
  updatedAt: number
}

/** A reminder derived from car data (test/insurance/service next-due) or custom. */
export interface DerivedReminder {
  key: string
  carId: string
  carName: string
  carImage?: string
  title: string
  dueDate: string
  time?: string
  daysLeft: number
  source: 'test' | 'license' | 'insurance' | 'service' | 'block' | 'custom'
  customId?: string
}

export interface UserProfile {
  uid: string
  displayName: string
  email: string
  photoUrl?: string
}
