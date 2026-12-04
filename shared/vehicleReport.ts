/** Deep vehicle report — everything public about a car, from its plate number.
 *
 *  What the paid "10 ₪ reports" sell is mostly this same open data, plus two
 *  things no one can pull by plate alone (see PAID_CHECKS in vehicleInsights):
 *  insurance claims (owner's ID needed) and liens (a paid registry search).
 *
 *  Strategy (all client-side, no API keys):
 *   1. SEED sources: every plate-keyed Ministry of Transport dataset on
 *      data.gov.il (CKAN), with its real plate column (verified 12/2026).
 *   2. DISCOVERY: search the catalog for further plate-keyed datasets, so new
 *      ones are picked up without an update. Cached 24h.
 *   3. QUERY every source in parallel; merge single-record sources, keep the
 *      list ones (ownership history, recalls) as lists.
 *   4. JOIN by model (manufacturer + model code + year): the WLTP spec sheet,
 *      the importer's price list when new, and how many are on the road.
 *      Open recalls are joined to the manufacturer notice (how it is fixed,
 *      the importer's phone).
 *   5. VIN decode via NHTSA vPIC for whatever the registry doesn't publish.
 */

const CKAN = 'https://data.gov.il/api/3/action'

/** Where the discovered-sources list is cached; each app plugs in its own storage. */
export const reportCache: { get: (key: string) => string | null; set: (key: string, value: string) => void } = {
  get: () => null,
  set: () => {},
}
// v2: seeds now carry their real plate columns; older caches had them wrong
const CACHE_KEY = 'car360:datagov:sources:v2'
const CACHE_TTL = 24 * 60 * 60 * 1000

/** What a dataset says about the car, so the report knows how to read it. */
export type SourceKind =
  | 'registry'
  | 'tires'
  | 'history'
  | 'owners'
  | 'cancelled'
  | 'inactive'
  | 'heavy'
  | 'public'
  | 'twoWheel'
  | 'import'
  | 'recall'
  | 'disabledTag'
  | 'safetyKit'
  | 'filter'
  | 'other'

export interface SourceDef {
  resourceId: string
  /** human title shown in the report's sources list */
  title: string
  /** field holding the plate number (resolved lazily) */
  plateField?: string
  /** the plate column is text, zero-padded to 8 digits */
  plateText?: boolean
  /** seeds are always queried even if discovery fails */
  seed?: boolean
  kind?: SourceKind
}

/** Every plate-keyed Ministry of Transport resource (checked against data.gov.il). */
const SEEDS: Omit<SourceDef, 'seed'>[] = [
  { resourceId: '053cea08-09bc-40ec-8f7a-156f0677aff3', title: 'מאגר הרישוי — רכב פרטי ומסחרי', plateField: 'mispar_rechev', kind: 'registry' },
  { resourceId: '56063a99-8a3e-4ff4-912e-5966c0279bad', title: 'היסטוריית הרכב — ק״מ, מקוריות ושינויים', plateField: 'mispar_rechev', kind: 'history' },
  { resourceId: 'bb2355dc-9ec7-4f06-9c3f-3344672171da', title: 'היסטוריית בעלויות', plateField: 'mispar_rechev', kind: 'owners' },
  { resourceId: '36bf1404-0be4-49d2-82dc-2f1ead4a8b93', title: 'ריקולים שטרם בוצעו', plateField: 'MISPAR_RECHEV', kind: 'recall' },
  { resourceId: '0866573c-40cd-4ca8-91d2-9dd2d7a492e5', title: 'צמיגים ווו גרירה', plateField: 'mispar_rechev', kind: 'tires' },
  { resourceId: '851ecab1-0622-4dbe-a6c7-f950cf82abf9', title: 'ירדו מהכביש — ביטול סופי', plateField: 'mispar_rechev', kind: 'cancelled' },
  { resourceId: '4e6b9724-4c1e-43f0-909a-154d4cc4e046', title: 'ירדו מהכביש — ביטול סופי (2010 ואילך)', plateField: 'mispar_rechev', plateText: true, kind: 'cancelled' },
  { resourceId: 'ec8cbc34-72e1-4b69-9c48-22821ba0bd6c', title: 'ירדו מהכביש — ביטול סופי (2000 ואילך)', plateField: 'mispar_rechev', plateText: true, kind: 'cancelled' },
  { resourceId: 'f6efe89a-fb3d-43a4-bb61-9bf12a9b9099', title: 'כלי רכב לא פעילים', plateField: 'mispar_rechev', kind: 'inactive' },
  { resourceId: '6f6acd03-f351-4a8f-8ecf-df792f4f573a', title: 'כלי רכב לא פעילים (ללא קוד דגם)', plateField: 'mispar_rechev', kind: 'inactive' },
  { resourceId: 'cd3acc5c-03c3-4c89-9c54-d40f93c0d790', title: 'רכב מעל 3.5 טון / ללא קוד דגם', plateField: 'mispar_rechev', kind: 'heavy' },
  { resourceId: 'bf9df4e2-d90d-4c0a-a400-19e15af8e95f', title: 'כלי רכב דו-גלגליים', plateField: 'mispar_rechev', kind: 'twoWheel' },
  { resourceId: 'cf29862d-ca25-4691-84f6-1be60dcb4a1e', title: 'רכב ציבורי (מונית / אוטובוס)', plateField: 'mispar_rechev', kind: 'public' },
  { resourceId: '03adc637-b6fe-402b-9937-7c3d3afc9140', title: 'יבוא אישי', plateField: 'mispar_rechev', kind: 'import' },
  { resourceId: 'c8b9f9c8-4612-4068-934f-d4acd2e3c06e', title: 'תג חניה לנכה', plateField: 'MISPAR RECHEV', kind: 'disabledTag' },
  { resourceId: '83bfb278-7be1-4dab-ae2d-40125a923da1', title: 'מערכות בטיחות שהותקנו (זכאות להנחה)', plateField: 'mispar_rechev', kind: 'safetyKit' },
  { resourceId: '7cb2bd95-bf2e-49b6-aea1-fcb5ff6f0473', title: 'מסננים לצמצום פליטה', plateField: 'mispar_rechev', kind: 'filter' },
  { resourceId: '786b33b5-75c4-42a3-a241-b1af3c9ca487', title: 'נקודות עיגון למטען', plateField: 'mispar_rechev', kind: 'other' },
]
export const SEED_SOURCES: SourceDef[] = SEEDS.map((s) => ({ ...s, seed: true }))

/** Keyed by model, not by plate: joined on manufacturer + model code + year. */
const MODEL_SPECS = '142afde2-6228-49f9-8a29-9b6c3a0cbe40' // WLTP spec sheet
const MODEL_PRICES = '39f455bf-6db0-4926-859d-017f34eacbcb' // importers' price list when new
const MODEL_COUNTS = '5e87a7a1-2f6f-41c1-8aec-7216d52a6cf6' // how many are registered
const RECALL_NOTICES = '2c33523f-87aa-44ec-a736-edbb0a82975e' // manufacturer recall notices
const JOINED = new Set([MODEL_SPECS, MODEL_PRICES, MODEL_COUNTS, RECALL_NOTICES])

/** Catalog keywords used to discover further plate-keyed datasets. */
const DISCOVERY_QUERIES = ['רכב', 'רישוי כלי רכב', 'ריקול', 'ירידה מהכביש', 'יבוא אישי', 'היסטוריית כלי רכב', 'בעלויות']

export interface RawHit {
  source: SourceDef
  record: Record<string, unknown>
}

/** One period of ownership, oldest first. */
export interface OwnerRecord {
  /** YYYY-MM */
  month: string
  type: string
}

export interface RecallRecord {
  id?: number
  kind?: string
  category?: string
  description?: string
  /** YYYY-MM-DD */
  opened?: string
  fix?: string
  importer?: string
  phone?: string
  website?: string
}

export interface VehicleReport {
  plate: string
  hits: RawHit[]
  /** merged view of every single-record field found, first non-empty value wins */
  merged: Record<string, unknown>
  /** the registry's own status for the plate */
  status: 'active' | 'inactive' | 'cancelled' | 'unknown'
  /** ownership history (published for cars on the road since 2017), oldest first */
  owners: OwnerRecord[]
  /** the km / originality / changes record (cars on the road since 2017) */
  history?: Record<string, unknown>
  recalls: RecallRecord[]
  /** the model's WLTP spec sheet */
  model?: Record<string, unknown>
  /** the importer's list price when new */
  price?: { value: number; importer?: string }
  /** how many of this exact model and year are registered */
  onRoad?: { active: number; inactive: number }
  vin?: string
  vinDecode?: Record<string, string>
  /** sources that actually returned a record */
  matchedSources: string[]
  /** sources queried in total */
  queriedCount: number
  errors: string[]
}

/* ------------------------------ CKAN plumbing ----------------------------- */

async function ckan<T>(action: string, params: Record<string, string>): Promise<T> {
  const qs = new URLSearchParams(params).toString()
  const res = await fetch(`${CKAN}/${action}?${qs}`)
  if (!res.ok) throw new Error(`CKAN ${action} ${res.status}`)
  const json = (await res.json()) as { success?: boolean; result?: T }
  if (!json.success) throw new Error(`CKAN ${action} unsuccessful`)
  return json.result as T
}

async function search(resourceId: string, filters: Record<string, unknown>, limit = 20): Promise<Record<string, unknown>[]> {
  const r = await ckan<{ records?: Record<string, unknown>[] }>('datastore_search', {
    resource_id: resourceId,
    filters: JSON.stringify(filters),
    limit: String(limit),
  })
  return r.records ?? []
}

const PLATE_FIELD_RE = /^(mispar[ _]?rechev|mspr_rechev|rechev_mispar|mis_rechev)$/i

/** Resolve which column holds the plate number for a resource (0-row probe). */
async function resolvePlateField(resourceId: string): Promise<{ field: string; text: boolean } | null> {
  try {
    const r = await ckan<{ fields?: { id: string; type?: string }[] }>('datastore_search', {
      resource_id: resourceId,
      limit: '0',
    })
    const fields = r.fields ?? []
    const hit =
      fields.find((f) => PLATE_FIELD_RE.test(f.id)) ?? fields.find((f) => /mispar/i.test(f.id) && /rechev/i.test(f.id))
    return hit ? { field: hit.id, text: hit.type === 'text' } : null
  } catch {
    return null
  }
}

/* ------------------------------- discovery -------------------------------- */

interface CachedSources {
  at: number
  /** discovered sources only: the seeds always come from this file */
  sources: SourceDef[]
}

function readCache(): SourceDef[] | null {
  try {
    const raw = reportCache.get(CACHE_KEY)
    if (!raw) return null
    const c = JSON.parse(raw) as CachedSources
    if (Date.now() - c.at > CACHE_TTL) return null
    return c.sources
  } catch {
    return null
  }
}

function writeCache(sources: SourceDef[]) {
  try {
    reportCache.set(CACHE_KEY, JSON.stringify({ at: Date.now(), sources } satisfies CachedSources))
  } catch {
    /* quota — non-fatal */
  }
}

interface Pkg {
  title?: string
  resources?: { id: string; name?: string; datastore_active?: boolean }[]
}

/** Find every datastore resource in the catalog that is keyed by a plate. */
export async function discoverSources(): Promise<SourceDef[]> {
  const cached = readCache()
  if (cached) return [...SEED_SOURCES, ...cached]

  const known = new Set([...SEED_SOURCES.map((s) => s.resourceId), ...JOINED])
  const found: SourceDef[] = []
  try {
    const results = await Promise.allSettled(
      DISCOVERY_QUERIES.map((q) => ckan<{ results?: Pkg[] }>('package_search', { q, rows: '40' })),
    )
    const candidates: SourceDef[] = []
    for (const r of results) {
      if (r.status !== 'fulfilled') continue
      for (const pkg of r.value.results ?? []) {
        for (const res of pkg.resources ?? []) {
          if (!res.datastore_active || known.has(res.id)) continue
          if (candidates.some((c) => c.resourceId === res.id)) continue
          candidates.push({
            resourceId: res.id,
            title: [pkg.title, res.name].filter(Boolean).join(' · ') || 'מאגר נוסף',
            kind: 'other',
          })
        }
      }
    }
    // probe candidates for a plate column (bounded, in parallel)
    const probes = await Promise.allSettled(
      candidates.slice(0, 40).map(async (c) => ({ ...c, probe: await resolvePlateField(c.resourceId) })),
    )
    for (const p of probes) {
      if (p.status !== 'fulfilled' || !p.value.probe) continue
      const { probe, ...src } = p.value
      found.push({ ...src, plateField: probe.field, plateText: probe.text })
    }
  } catch {
    /* discovery is best-effort — seeds still work */
  }

  writeCache(found)
  return [...SEED_SOURCES, ...found]
}

/* --------------------------------- query ---------------------------------- */

async function querySource(src: SourceDef, plate: string): Promise<RawHit[]> {
  let field = src.plateField
  let text = src.plateText
  if (!field) {
    const probe = await resolvePlateField(src.resourceId)
    if (!probe) return []
    field = probe.field
    text = probe.text
  }
  // text columns keep the leading zeros of the 8-digit format; try both forms
  const value = text ? [...new Set([plate.padStart(8, '0'), plate])] : Number(plate)
  const records = await search(src.resourceId, { [field]: value })
  return records.map((record) => ({ source: { ...src, plateField: field, plateText: text }, record }))
}

const EMPTY_RE = /^(|null|undefined|לא ידוע|לא רלוונטי|-|0000-00-00)$/i

function isEmpty(v: unknown): boolean {
  if (v == null) return true
  if (typeof v === 'string') return EMPTY_RE.test(v.trim())
  return false
}

/* ------------------------------ model joins ------------------------------- */

function asNumber(v: unknown): number | undefined {
  if (isEmpty(v)) return undefined
  const n = Number(String(v).trim())
  return Number.isFinite(n) ? n : undefined
}

/** Manufacturer + model code + year (+ model type when known) — the key every
 *  model-level dataset shares. Missing for imports, two-wheelers and trucks. */
function modelKey(m: Record<string, unknown>): Record<string, unknown> | null {
  const tozeret = asNumber(m['tozeret_cd'])
  const degem = asNumber(m['degem_cd'])
  const year = asNumber(m['shnat_yitzur'])
  if (tozeret == null || degem == null || year == null) return null
  const key: Record<string, unknown> = { tozeret_cd: tozeret, degem_cd: degem, shnat_yitzur: year }
  const sug = firstString(m, ['sug_degem'])
  if (sug) key.sug_degem = sug
  return key
}

async function joinModel(report: VehicleReport) {
  const key = modelKey(report.merged)
  if (!key) return
  const [specs, prices, counts] = await Promise.allSettled([
    search(MODEL_SPECS, key, 1),
    search(MODEL_PRICES, key, 1),
    search(MODEL_COUNTS, key, 1),
  ])
  if (specs.status === 'fulfilled' && specs.value[0]) report.model = specs.value[0]
  if (prices.status === 'fulfilled' && prices.value[0]) {
    const value = asNumber(prices.value[0]['mehir'])
    if (value) report.price = { value, importer: firstString(prices.value[0], ['shem_yevuan']) }
  }
  if (counts.status === 'fulfilled' && counts.value[0]) {
    const c = counts.value[0]
    report.onRoad = { active: asNumber(c['mispar_rechavim_pailim']) ?? 0, inactive: asNumber(c['mispar_rechavim_le_pailim']) ?? 0 }
  }
}

/** The manufacturer notice behind each open recall: how it is fixed, and who to call. */
async function joinRecalls(report: VehicleReport) {
  await Promise.allSettled(
    report.recalls.map(async (r) => {
      if (r.id == null) return
      const [notice] = await search(RECALL_NOTICES, { RECALL_ID: r.id }, 1)
      if (!notice) return
      r.fix = firstString(notice, ['OFEN_TIKUN'])
      r.importer = firstString(notice, ['YEVUAN_TEUR'])
      r.phone = firstString(notice, ['TELEPHONE'])
      r.website = firstString(notice, ['WEBSITE'])?.toLowerCase()
      r.description ??= firstString(notice, ['TEUR_TAKALA'])
    }),
  )
}

/* ------------------------------ VIN decoding ------------------------------ */

/** Decode a 17-char VIN via NHTSA vPIC (free, CORS-enabled, worldwide). */
export async function decodeVin(vin: string): Promise<Record<string, string> | null> {
  const clean = vin.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!/^[A-HJ-NPR-Z0-9]{11,17}$/.test(clean)) return null
  try {
    const res = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(clean)}?format=json`)
    if (!res.ok) return null
    const json = (await res.json()) as { Results?: Record<string, string>[] }
    const row = json.Results?.[0]
    if (!row) return null
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(row)) {
      if (typeof v === 'string' && v.trim() && !/^(Not Applicable|0)$/i.test(v.trim())) out[k] = v.trim()
    }
    return Object.keys(out).length > 2 ? out : null
  } catch {
    return null
  }
}

/* --------------------------------- report --------------------------------- */

export function normalizePlate(input: string): string {
  return input.replace(/\D/g, '').replace(/^0+(?=\d{5})/, '')
}

const ACTIVE_KINDS = new Set<SourceKind>(['registry', 'heavy', 'twoWheel', 'public', 'import'])
/** sources whose records are lists, not facts about the car to merge */
const LIST_KINDS = new Set<SourceKind>(['owners', 'recall'])

/** Build the deepest report we can for a plate number. */
export async function buildVehicleReport(
  plateInput: string,
  onProgress?: (done: number, total: number) => void,
): Promise<VehicleReport> {
  const plate = normalizePlate(plateInput)
  const errors: string[] = []
  const report: VehicleReport = {
    plate,
    hits: [],
    merged: {},
    status: 'unknown',
    owners: [],
    recalls: [],
    matchedSources: [],
    queriedCount: 0,
    errors,
  }
  if (plate.length < 5) {
    errors.push('מספר רישוי לא תקין')
    return report
  }

  let sources: SourceDef[]
  try {
    sources = await discoverSources()
  } catch {
    sources = SEED_SOURCES
  }
  // the joins after the plate queries count as one more step
  const total = sources.length + 1
  report.queriedCount = sources.length

  let done = 0
  const results = await Promise.allSettled(
    sources.map(async (s) => {
      try {
        return await querySource(s, plate)
      } finally {
        onProgress?.(++done, total)
      }
    }),
  )

  for (const r of results) {
    if (r.status === 'fulfilled') report.hits.push(...r.value)
    else errors.push(String(r.reason))
  }

  // merge: first non-empty value per field wins (seeds are ordered first)
  for (const hit of report.hits) {
    const kind = hit.source.kind ?? 'other'
    if (!report.matchedSources.includes(hit.source.title)) report.matchedSources.push(hit.source.title)
    if (kind === 'history') report.history ??= hit.record
    if (LIST_KINDS.has(kind)) continue
    for (const [k, v] of Object.entries(hit.record)) {
      if (k === '_id' || k === 'rank') continue
      if (isEmpty(v)) continue
      if (isEmpty(report.merged[k])) report.merged[k] = v
    }
  }

  report.owners = report.hits
    .filter((h) => h.source.kind === 'owners')
    .map((h) => {
      const raw = String(h.record['baalut_dt'] ?? '').replace(/\D/g, '')
      return { month: raw.length >= 6 ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}` : '', type: String(h.record['baalut'] ?? '').trim() }
    })
    .filter((o) => o.month)
    .sort((a, b) => a.month.localeCompare(b.month))

  report.recalls = report.hits
    .filter((h) => h.source.kind === 'recall')
    .map((h) => ({
      id: asNumber(h.record['RECALL_ID']),
      kind: firstString(h.record, ['SUG_RECALL']),
      category: firstString(h.record, ['SUG_TAKALA']),
      description: firstString(h.record, ['TEUR_TAKALA']),
      opened: firstString(h.record, ['TAARICH_PTICHA']),
    }))

  const kinds = new Set(report.hits.map((h) => h.source.kind))
  report.status = kinds.has('cancelled')
    ? 'cancelled'
    : [...ACTIVE_KINDS].some((k) => kinds.has(k))
      ? 'active'
      : kinds.has('inactive')
        ? 'inactive'
        : 'unknown'

  const vin = firstString(report.merged, ['misgeret', 'shilda', 'mispar_shilda'])
  const [, , vinDecode] = await Promise.allSettled([joinModel(report), joinRecalls(report), vin ? decodeVin(vin) : Promise.resolve(null)])
  if (vin) {
    report.vin = vin
    if (vinDecode.status === 'fulfilled' && vinDecode.value) report.vinDecode = vinDecode.value
  }
  onProgress?.(total, total)

  return report
}

export function firstString(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const k of keys) {
    const v = obj[k]
    if (!isEmpty(v)) return String(v).trim()
  }
  return undefined
}

export { isEmpty }
