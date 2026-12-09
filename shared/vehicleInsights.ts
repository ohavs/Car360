/** What a buyer needs to know, read out of the raw vehicle report: the key
 *  facts first (km, hands, origin, test, recalls…), then what to watch out
 *  for, then the spec — and every dry identifier grouped at the end. */

import { firstString, isEmpty, type OwnerRecord, type VehicleReport } from './vehicleReport'
import { prettifyKey, VIN_FIELDS } from './vehicleFields'

export type Tone = 'ok' | 'warn' | 'danger' | 'neutral'

export interface KeyFact {
  id: 'km' | 'hands' | 'origin' | 'test' | 'recalls' | 'changes' | 'age' | 'price'
  label: string
  value: string
  detail?: string
  tone: Tone
}

export interface Flag {
  tone: 'danger' | 'warn' | 'info' | 'ok'
  title: string
  detail?: string
}

export interface OwnerRow {
  /** "יד 2", or "סוחר" */
  label: string
  type: string
  /** "12/2017 – 5/2018" */
  period: string
  /** "1 שנה ו-5 חודשים" */
  length?: string
  dealer: boolean
  current: boolean
}

export interface Row {
  label: string
  value: string
  hint?: string
  ltr?: boolean
}

export interface RowGroup {
  title: string
  subtitle?: string
  rows: Row[]
}

export interface Insights {
  title: string
  subtitle?: string
  /** year of manufacture, from the registry */
  year?: number
  status: { tone: Tone; label: string }
  facts: KeyFact[]
  flags: Flag[]
  owners: OwnerRow[]
  /** ownership and km history are published only for cars on the road since 2017 */
  historyCovered: boolean
  safety: string[]
  comfort: string[]
  spec: Row[]
  dry: RowGroup[]
}

/** The checks no open database answers by plate — what the paid reports add. */
export const PAID_CHECKS = [
  {
    id: 'insurance',
    title: 'תאונות ותביעות ביטוח',
    covers: 'כל תביעה ששולמה: תאונות, סכומים, ירידת ערך, אובדן גמור וגניבה. תאונה שתוקנה בלי ביטוח לא תופיע.',
    provider: 'מרכז הסליקה של חברות הביטוח (INFOCAR)',
    price: '12 ₪',
    needs: 'ת״ז של הבעלים ותאריך תחילת הבעלות שברישיון הרכב — בקשו מהמוכר',
    url: 'https://infocar.co.il/',
  },
  {
    id: 'liens',
    title: 'שעבודים ועיקולים',
    covers: 'הלוואה או משכון על הרכב. שעבוד נשאר על הרכב גם אחרי שקניתם אותו.',
    provider: 'רשם המשכונות, משרד המשפטים',
    price: 'כ-12 ₪',
    needs: 'מספר רישוי בלבד',
    url: 'https://www.gov.il/he/service/pawn_perusal',
  },
  {
    id: 'stolen',
    title: 'דווח כגנוב',
    covers: 'האם הרכב דווח למשטרה כגנוב.',
    provider: 'משטרת ישראל',
    price: 'חינם',
    needs: 'מספר רישוי בלבד',
    url: 'https://www.gov.il/he/service/licence_plate_stolen_vehicle_identification',
  },
] as const

/* -------------------------------- helpers --------------------------------- */

/** 114529 → "114,529" (no Intl: Hermes formats differently per device) */
export function thousands(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function num(v: unknown): number | undefined {
  if (isEmpty(v)) return undefined
  const n = Number(String(v).replace(/[^\d.-]/g, ''))
  return Number.isFinite(n) ? n : undefined
}

/** "2017-12-05", "2017-12", "2021-8", 2014, "20230419" → a date */
function parseDate(v: unknown): Date | undefined {
  if (isEmpty(v)) return undefined
  const s = String(v).trim()
  let m = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?/.exec(s)
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3] ?? 1))
  m = /^(\d{4})(\d{2})(\d{2})?$/.exec(s)
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3] ?? 1))
  if (/^\d{4}$/.test(s)) return new Date(Number(s), 0, 1)
  return undefined
}

const dmy = (d: Date) => `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`
const my = (d: Date) => `${d.getMonth() + 1}/${d.getFullYear()}`
const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-')
  return `${Number(m)}/${y}`
}
const monthsBetween = (a: string, b: string) => {
  const [ay, am] = a.split('-').map(Number)
  const [by, bm] = b.split('-').map(Number)
  return (by! - ay!) * 12 + (bm! - am!)
}
const YEAR = 365.25 * 24 * 3600 * 1000

function lengthLabel(months: number): string | undefined {
  if (months <= 0) return 'פחות מחודש'
  const y = Math.floor(months / 12)
  const m = months % 12
  const years = y === 0 ? '' : y === 1 ? 'שנה' : y === 2 ? 'שנתיים' : `${y} שנים`
  const mons = m === 0 ? '' : m === 1 ? 'חודש' : m === 2 ? 'חודשיים' : `${m} חודשים`
  // "שנה ו-7 חודשים", but "שנה וחודשיים"
  return years && mons ? `${years} ו${/^\d/.test(mons) ? '-' : ''}${mons}` : years || mons
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`)

const OWNER_TYPE: Record<string, string> = {
  פרטי: 'פרטי',
  חברה: 'חברה',
  // the registry's "החכר" is any fleet lease: leasing and rental companies alike
  החכר: 'ליסינג/השכרה',
  ליסינג: 'ליסינג',
  השכרה: 'השכרה',
  סוחר: 'סוחר',
}
const ownerType = (t: string) => OWNER_TYPE[t.trim()] ?? t.trim()
const isDealer = (o: OwnerRecord) => o.type.trim() === 'סוחר'

const flag = (v: unknown) => num(v) === 1

/** the registry's make carries its country, often cut short: "מזדה יפן", "מיצובישי תאילנ" */
const COUNTRY = /\s+(יפן|גרמנ\S*|צרפת|קוריא\S*|ארה\S*|ספרד|איטלי\S*|צ'כי\S*|רומני\S*|טורקי\S*|תורכי\S*|סין|אנגלי\S*|בריטני\S*|בלגי\S*|הודו|תאילנ\S*|מקסיק\S*|שבדי\S*|הונגרי\S*|סלובק\S*|פולי\S*|ברזיל|אוסטרי\S*|הולנד|קנד\S*|פורטוגל|סלובנ\S*|מרוקו|ישראל|ארגנטינ\S*|אינדונז\S*|מלזי\S*|טייוו\S*|דר\S* אפר\S*|אוסטרלי\S*|ויאטנ\S*|פינלנד)$/
function makeName(raw?: string): string | undefined {
  return raw?.replace(COUNTRY, '').trim() || raw
}

/* ------------------------------- safety kit -------------------------------- */

const SAFETY: [string, string][] = [
  ['abs_ind', 'ABS'],
  ['bakarat_yatzivut_ind', 'בקרת יציבות'],
  ['maarechet_ezer_labalam_ind', 'מערכת עזר לבלימה'],
  ['nitur_merhak_milfanim_ind', 'ניטור מרחק מלפנים'],
  ['zihuy_holchey_regel_ind', 'זיהוי הולכי רגל'],
  ['blimat_hirum_lifnei_holhei_regel_ofanaim', 'בלימת חירום להולכי רגל ורוכבים'],
  ['bakarat_stiya_menativ_ind', 'התרעת סטייה מנתיב'],
  ['bakarat_stiya_activ_s', 'שמירה אקטיבית בנתיב'],
  ['zihuy_beshetah_nistar_ind', 'זיהוי בשטח מת'],
  ['hitnagshut_cad_shetah_met', 'מניעת התנגשות בשטח מת'],
  ['zihuy_matzav_hitkarvut_mesukenet_ind', 'זיהוי התקרבות מסוכנת'],
  ['zihuy_rechev_do_galgali', 'זיהוי רכב דו-גלגלי'],
  ['bakarat_shyut_adaptivit_ind', 'בקרת שיוט אדפטיבית'],
  ['bakarat_mehirut_isa', 'התאמת מהירות חכמה'],
  ['zihuy_tamrurey_tnua_ind', 'זיהוי תמרורים'],
  ['blima_otomatit_nesia_leahor', 'בלימה אוטומטית ברוורס'],
  ['matzlemat_reverse_ind', 'מצלמת רוורס'],
  ['hayshaney_lahatz_avir_batzmigim_ind', 'חיישני לחץ אוויר'],
  ['hayshaney_hagorot_ind', 'חיישני חגורות'],
  ['teura_automatit_benesiya_kadima_ind', 'תאורה אוטומטית'],
  ['shlita_automatit_beorot_gvohim_ind', 'אורות גבוהים אוטומטיים'],
  ['alco_lock', 'נעילת אלכוהול'],
]

const COMFORT: [string, string][] = [
  ['mazgan_ind', 'מזגן'],
  ['hege_koah_ind', 'הגה כוח'],
  ['halon_bagg_ind', 'חלון גג'],
  ['galgaley_sagsoget_kala_ind', 'חישוקי סגסוגת'],
]

/* ---------------------------- the dry columns ------------------------------ */

/** Labels for every column that lands in the "dry data" groups. */
const LABELS: Record<string, string> = {
  misgeret: 'מספר שלדה (VIN)',
  shilda: 'מספר שלדה (VIN)',
  mispar_shilda: 'מספר שלדה (VIN)',
  mispar_manoa: 'מספר מנוע',
  degem_manoa: 'דגם מנוע',
  tozar_manoa: 'יצרן המנוע',
  degem_nm: 'קוד הדגם',
  degem_cd: 'מספר דגם',
  tozeret_cd: 'קוד יצרן',
  tozeret_nm: 'יצרן ברישוי',
  tozeret_eretz_nm: 'ארץ ייצור',
  sug_degem: 'סוג דגם',
  horaat_rishum: 'הוראת רישום',
  tzeva_cd: 'קוד צבע',
  sug_rechev_nm: 'סוג רכב',
  sug_rechev_cd: 'קוד סוג רכב',
  sug_rechev_EU_cd: 'סיווג אירופי',
  sug_rechev_EU_nm: 'סיווג אירופי',
  tkina_EU: 'סיווג אירופי',
  kvuzat_agra_cd: 'קבוצת אגרה',
  kod_omes_tzmig_kidmi: 'קוד עומס צמיג קדמי',
  kod_omes_tzmig_ahori: 'קוד עומס צמיג אחורי',
  kod_mehirut_tzmig_kidmi: 'קוד מהירות צמיג קדמי',
  kod_mehirut_tzmig_ahori: 'קוד מהירות צמיג אחורי',
  kod_omes_zmig_kidmi: 'קוד עומס צמיג קדמי',
  kod_omes_zmig_ahori: 'קוד עומס צמיג אחורי',
  kod_mehirut_zmig_kidmi: 'קוד מהירות צמיג קדמי',
  kod_mehirut_zmig_ahori: 'קוד מהירות צמיג אחורי',
  mida_zmig_kidmi: 'צמיג קדמי',
  mida_zmig_ahori: 'צמיג אחורי',
  sug_delek_cd: 'קוד דלק',
  delek_cd: 'קוד דלק',
  hanaa_cd: 'קוד הנעה',
  technologiat_hanaa_cd: 'קוד טכנולוגיית הנעה',
  sug_tkina_nm: 'תקינה',
  sug_tkina_cd: 'קוד תקינה',
  sug_mamir_nm: 'סוג ממיר',
  sug_mamir_cd: 'קוד ממיר',
  gova: 'גובה',
  mishkal_azmi: 'משקל עצמי',
  mishkal_mitan_harama: 'משקל מטען',
  mispar_mekomot: 'מקומות ישיבה',
  mispar_mekomot_leyd_nahag: 'מקומות ליד הנהג',
  kvutzat_sug_rechev: 'קבוצת סוג רכב',
  sranim: 'סרנים',
  kosher_grira_bli_blamim: 'כושר גרירה ללא בלמים',
  mispar_halonot_hashmal: 'חלונות חשמל',
  argaz_ind: 'ארגז',
  madad_yarok: 'מדד ירוק',
  kamut_CO2: 'פליטת CO₂ (ג׳/ק״מ)',
  kamut_NOX: 'פליטת NOx',
  kamut_PM10: 'פליטת חלקיקים',
  kamut_HC: 'פליטת HC',
  kamut_HC_NOX: 'פליטת HC+NOx',
  kamut_CO: 'פליטת CO',
  CO2_WLTP: 'CO₂ לפי WLTP',
  CO2_WLTP_NEDC: 'CO₂ לפי NEDC',
  HC_WLTP: 'HC לפי WLTP',
  PM_WLTP: 'חלקיקים לפי WLTP',
  NOX_WLTP: 'NOx לפי WLTP',
  CO_WLTP: 'CO לפי WLTP',
  bitul_nm: 'סטטוס ביטול',
  bitul_cd: 'קוד ביטול',
  updated_dt: 'עודכן',
  taarich_hatkana: 'תאריך התקנה',
  'TAARICH HAFAKAT TAG': 'תאריך הנפקת התג',
  'SUG TAV': 'סוג התג',
  sug_yevu: 'סוג יבוא',
  tokef_dt: 'תוקף רישיון',
  mivchan_acharon_dt: 'טסט אחרון',
  moed_aliya_lakvish: 'עלייה לכביש',
  rishum_rishon_dt: 'רישום ראשון',
  bitul_dt: 'תאריך ביטול',
  dg_metach_solela: 'דגם מתח סוללה',
  mispar_rechavim_pailim: 'פעילים מאותו דגם',
}

/** keys every group already shows, or that say nothing (ids, sources) */
const SKIP = /^(_id|rank|mispar_rechev|MISPAR_RECHEV|MISPAR RECHEV|.*_source|.*_makor_hatkana|baalut_dt|hanaa_cd|delek_cd|sug_delek_cd|sug_tkina_cd|sug_mamir_cd|technologiat_hanaa_cd)$/

/* -------------------------------- insights -------------------------------- */

export function buildInsights(report: VehicleReport, now = new Date()): Insights {
  const m = report.merged
  const model = report.model ?? {}
  const h = report.history ?? {}
  const used = new Set<string>()
  const take = (keys: string[], from: Record<string, unknown>[] = [m, model]) => {
    for (const k of keys) used.add(k)
    for (const src of from) {
      const v = firstString(src, keys)
      if (v) return v
    }
    return undefined
  }

  /* ---- who it is ---- */
  const make = take(['tozar'], [model]) ?? makeName(take(['tozeret_nm']))
  const name = take(['kinuy_mishari']) ?? take(['degem_nm'])
  const trim = take(['ramat_gimur'])
  const year = num(take(['shnat_yitzur']))
  const title = [make, name].filter(Boolean).join(' ') || 'רכב'
  const subtitle = [trim, year].filter(Boolean).join(' · ') || undefined

  const facts: KeyFact[] = []
  const flags: Flag[] = []
  const historyCovered = report.history != null || report.owners.length > 0
  const notPublished = 'מתפרסמים רק לרכבים שעלו לכביש מ-2017'

  /* ---- status ---- */
  const cancelledAt = parseDate(take(['bitul_dt']))
  const status: Insights['status'] =
    report.status === 'cancelled'
      ? { tone: 'danger', label: 'ירד מהכביש' }
      : report.status === 'inactive'
        ? { tone: 'warn', label: 'לא פעיל' }
        : report.status === 'active'
          ? { tone: 'ok', label: 'פעיל' }
          : { tone: 'neutral', label: 'לא נמצא ברישוי' }
  if (report.status === 'cancelled')
    flags.push({
      tone: 'danger',
      title: 'הרישום בוטל — הרכב ירד מהכביש',
      detail: cancelledAt ? `ביטול סופי ב-${dmy(cancelledAt)}. רכב כזה לא חוזר לכביש.` : 'רכב כזה לא חוזר לכביש.',
    })
  if (report.status === 'inactive')
    flags.push({ tone: 'warn', title: 'הרכב לא פעיל ברישוי', detail: 'אין לו רישיון בתוקף. בררו למה לפני שקונים.' })

  /* ---- km ---- */
  const km = num(h['kilometer_test_aharon'])
  used.add('kilometer_test_aharon')
  const firstOnRoad = parseDate(take(['rishum_rishon_dt'], [h])) ?? parseDate(take(['moed_aliya_lakvish']))
  const lastTest = parseDate(take(['mivchan_acharon_dt']))
  let perYear: number | undefined
  if (km && km > 0) {
    const years = firstOnRoad ? ((lastTest ?? now).getTime() - firstOnRoad.getTime()) / YEAR : 0
    perYear = years >= 0.75 ? km / years : undefined
    facts.push({
      id: 'km',
      label: 'ק״מ',
      value: thousands(km),
      detail: [perYear ? `כ-${thousands(Math.round(perYear / 500) * 500)} בשנה` : null, lastTest ? `בטסט ${dmy(lastTest)}` : 'בטסט האחרון']
        .filter(Boolean)
        .join(' · '),
      tone: perYear && perYear > 25000 ? 'warn' : 'ok',
    })
    if (perYear && perYear > 25000)
      flags.push({
        tone: 'warn',
        title: 'נסועה גבוהה',
        detail: `כ-${thousands(Math.round(perYear / 500) * 500)} ק״מ בשנה, כשהממוצע לרכב פרטי בישראל הוא כ-15,000.`,
      })
  } else if (historyCovered) {
    facts.push({ id: 'km', label: 'ק״מ', value: 'לא נמדד', detail: 'לא נרשם בטסט האחרון', tone: 'neutral' })
  } else {
    // older cars: the ministry doesn't publish km or hands, say it once
    facts.push({ id: 'km', label: 'ק״מ וידיים', value: 'לא פורסמו', detail: notPublished, tone: 'neutral' })
    flags.push({
      tone: 'info',
      title: 'ק״מ וידיים לא מופיעים במאגר',
      detail: 'משרד התחבורה מפרסם אותם רק לרכבים מ-2017. בקשו מהמוכר את ספר הטיפולים והחשבוניות — רשום בהם הק״מ לאורך השנים.',
    })
  }

  /* ---- hands ---- */
  // back-to-back dealer records are one pass through the trade, not several
  const owners: (OwnerRecord & { dealers?: number })[] = []
  for (const o of report.owners) {
    const prev = owners[owners.length - 1]
    if (prev && isDealer(prev) && isDealer(o)) prev.dealers = (prev.dealers ?? 1) + 1
    else owners.push({ ...o })
  }
  const current = owners[owners.length - 1]
  const hands = owners.filter((o) => !isDealer(o)).length
  const dealerPasses = owners.length - hands
  const currentType = take(['baalut'])
  if (owners.length) {
    facts.push({
      id: 'hands',
      label: 'ידיים',
      value: hands ? `יד ${hands}` : 'סוחר בלבד',
      detail:
        current && isDealer(current)
          ? 'כעת על שם סוחר'
          : dealerPasses
            ? `ועוד ${plural(dealerPasses, 'מעבר אחד', 'מעברים')} דרך סוחר`
            : current
              ? `הנוכחית מ-${monthLabel(current.month)}`
              : undefined,
      tone: hands >= 4 ? 'warn' : 'ok',
    })
    const span = monthsBetween(owners[0]!.month, `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`)
    if (hands >= 4)
      flags.push({
        tone: 'warn',
        title: `יד ${hands} — הרכב החליף ידיים הרבה`,
        detail: `${hands} בעלים ב${lengthLabel(span) ? `-${lengthLabel(span)}` : 'זמן קצר'}. שאלו למה כל אחד מכר.`,
      })
    if (current && isDealer(current))
      flags.push({ tone: 'info', title: 'כרגע רשום על שם סוחר', detail: 'קונים מסוחר: בקשו את כל ההיסטוריה ואת אישורי הטיפולים.' })
  } else if (historyCovered) {
    facts.push({ id: 'hands', label: 'ידיים', value: 'לא פורסם', tone: 'neutral' })
  }

  /* ---- origin ---- */
  const mkoriut = take(['mkoriut_nm'], [h])
  const importType = take(['sug_yevu'])
  const pastFleet = owners.find((o) => ['חברה', 'החכר', 'ליסינג', 'השכרה'].includes(o.type.trim()))
  if (mkoriut && /השכר/.test(mkoriut)) {
    facts.push({ id: 'origin', label: 'מקוריות', value: 'השכרה', detail: 'התחיל את דרכו בחברת השכרה', tone: 'warn' })
    flags.push({ tone: 'warn', title: 'רכב לשעבר השכרה', detail: 'הרבה נהגים ונסועה גבוהה. כדאי בדיקה יסודית במכון.' })
  } else if (mkoriut && /נהיג/.test(mkoriut)) {
    facts.push({ id: 'origin', label: 'מקוריות', value: 'לימוד נהיגה', detail: 'התחיל את דרכו כרכב לימוד', tone: 'warn' })
    flags.push({ tone: 'warn', title: 'לשעבר רכב לימוד נהיגה', detail: 'הבלמים, המצמד ותיבת ההילוכים עבדו קשה. כדאי בדיקה במכון.' })
  } else if (mkoriut && /החכר|ליסינג/.test(mkoriut)) {
    facts.push({ id: 'origin', label: 'מקוריות', value: 'ליסינג', detail: 'התחיל את דרכו בליסינג', tone: 'neutral' })
  } else if (mkoriut || importType) {
    const imp = mkoriut ?? importType!
    facts.push({ id: 'origin', label: 'מקוריות', value: imp.replace('-', ' '), tone: 'neutral' })
  } else if (pastFleet) {
    const t = ownerType(pastFleet.type)
    facts.push({ id: 'origin', label: 'מקוריות', value: `היה ${t}`, detail: `בבעלות ${t} מ-${monthLabel(pastFleet.month)}`, tone: t === 'השכרה' ? 'warn' : 'neutral' })
  } else if (owners.length) {
    facts.push({ id: 'origin', label: 'מקוריות', value: 'פרטי', detail: 'רק בעלות פרטית', tone: 'ok' })
  } else if (currentType) {
    // no history: only who holds it now (or last did) is known, not where it began
    facts.push({
      id: 'origin',
      label: report.status === 'active' ? 'בעלות נוכחית' : 'בעלות אחרונה',
      value: ownerType(currentType),
      tone: /השכר/.test(currentType) ? 'warn' : 'neutral',
    })
  }
  if (importType || (mkoriut && /יבוא/.test(mkoriut)))
    flags.push({ tone: 'info', title: 'יבוא אישי', detail: 'שירות, חלפים וריקולים לא תמיד עוברים דרך היבואן הרשמי.' })

  /* ---- test ---- */
  const tokef = parseDate(take(['tokef_dt']))
  if (tokef) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const days = Math.round((tokef.getTime() - today.getTime()) / (24 * 3600 * 1000))
    facts.push({
      id: 'test',
      label: 'טסט',
      value: `עד ${dmy(tokef)}`,
      detail:
        days < 0
          ? -days > 45
            ? `פג לפני ${lengthLabel(Math.round(-days / 30.44))}`
            : `פג לפני ${plural(-days, 'יום אחד', 'ימים')}`
          : days === 0
            ? 'מסתיים היום'
            : days <= 30
              ? `נשארו ${plural(days, 'יום אחד', 'ימים')}`
              : lastTest
                ? `נעשה ב-${dmy(lastTest)}`
                : undefined,
      tone: days < 0 ? 'danger' : days <= 30 ? 'warn' : 'ok',
    })
    if (days < 0 && report.status === 'active')
      flags.push({ tone: 'danger', title: 'הטסט פג', detail: 'אסור לנסוע ברכב עד שיעבור טסט. קחו את זה בחשבון במחיר.' })
  } else {
    facts.push({ id: 'test', label: 'טסט', value: 'לא ידוע', tone: 'neutral' })
  }

  /* ---- recalls ---- */
  const recalls = report.recalls.length
  facts.push({
    id: 'recalls',
    label: 'ריקולים',
    value: recalls ? (recalls === 1 ? 'פתוח אחד' : `${recalls} פתוחים`) : 'אין פתוחים',
    detail: recalls ? report.recalls[0]!.category : 'לפי משרד התחבורה',
    tone: recalls ? 'danger' : 'ok',
  })
  if (recalls)
    flags.push({
      tone: 'danger',
      title: recalls === 1 ? 'ריקול בטיחות שלא תוקן' : `${recalls} ריקולי בטיחות שלא תוקנו`,
      detail: 'התיקון בחינם אצל היבואן. הפרטים למטה.',
    })

  /* ---- registered changes ---- */
  if (report.history) {
    for (const k of ['shinui_mivne_ind', 'gapam_ind', 'shnui_zeva_ind', 'shinui_zmig_ind']) used.add(k)
    const changes: string[] = []
    if (flag(h['shinui_mivne_ind'])) {
      changes.push('מבנה')
      flags.push({ tone: 'warn', title: 'שינוי מבנה רשום', detail: 'שאלו את המוכר מה שונה ובקשו לראות את האישור.' })
    }
    if (flag(h['shnui_zeva_ind'])) {
      changes.push('צבע')
      flags.push({ tone: 'warn', title: 'צבע הרכב שונה', detail: 'לפעמים זה סימן לתיקון פחחות. שווה מדידת עובי צבע.' })
    }
    if (flag(h['gapam_ind'])) {
      changes.push('גפ״מ')
      flags.push({ tone: 'info', title: 'הותקנה מערכת גפ״מ', detail: 'ודאו שהמערכת מאושרת ושיש לה אישור תקינות.' })
    }
    if (flag(h['shinui_zmig_ind'])) {
      changes.push('צמיגים')
      flags.push({ tone: 'info', title: 'מידות הצמיגים שונו מהמקור' })
    }
    facts.push({
      id: 'changes',
      label: 'שינויים ברישום',
      value: changes.length ? changes.join(' · ') : 'ללא',
      detail: changes.length ? undefined : 'מבנה, צבע, גפ״מ, צמיגים',
      tone: changes.length ? 'warn' : 'ok',
    })
  }

  /* ---- age ---- */
  if (year) {
    const age = now.getFullYear() - year
    facts.push({
      id: 'age',
      label: 'גיל',
      value: age <= 0 ? 'חדש' : age === 1 ? 'שנה' : age === 2 ? 'שנתיים' : `${age} שנים`,
      detail: firstOnRoad ? `על הכביש מ-${my(firstOnRoad)}` : `שנת ייצור ${year}`,
      tone: 'neutral',
    })
  }

  /* ---- price when new ---- */
  if (report.price) {
    facts.push({
      id: 'price',
      label: 'מחיר כשהיה חדש',
      value: `₪${thousands(report.price.value)}`,
      detail: year ? `מחירון היבואן, ${year}` : 'מחירון היבואן',
      tone: 'neutral',
    })
  }

  /* ---- other registry flags ---- */
  const hit = (kind: string) => report.hits.find((x) => x.source.kind === kind)
  if (hit('public')) flags.push({ tone: 'warn', title: 'רשום כרכב ציבורי', detail: 'מונית, הסעות או אוטובוס — נסועה גבוהה בדרך כלל.' })
  const tag = hit('disabledTag')
  if (tag) {
    const at = parseDate(tag.record['TAARICH HAFAKAT TAG'])
    flags.push({ tone: 'info', title: 'הונפק לרכב תג נכה', detail: at ? `ב-${dmy(at)}. בדקו אם הותקנו התאמות לנהיגה.` : 'בדקו אם הותקנו התאמות לנהיגה.' })
  }
  if (hit('safetyKit')) flags.push({ tone: 'ok', title: 'הותקנו מערכות בטיחות מתקדמות', detail: 'הרכב זכאי להנחה בביטוח.' })

  /* ---- owners timeline ---- */
  let n = 0
  const nowYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const ownerRows: OwnerRow[] = owners.map((o, i) => {
    const dealer = isDealer(o)
    if (!dealer) n++
    const next = owners[i + 1]
    const last = i === owners.length - 1
    return {
      label: dealer ? 'סוחר' : `יד ${n}`,
      type: dealer && o.dealers ? `${o.dealers} סוחרים` : ownerType(o.type),
      period: `${monthLabel(o.month)} – ${last ? 'היום' : monthLabel(next!.month)}`,
      length: lengthLabel(monthsBetween(o.month, last ? nowYm : next!.month)),
      dealer,
      current: last,
    }
  })

  /* ---- equipment ---- */
  const safety = SAFETY.filter(([k]) => flag(model[k])).map(([, l]) => l)
  const comfort = COMFORT.filter(([k]) => flag(model[k])).map(([, l]) => l)
  const windows = num(model['mispar_halonot_hashmal'])
  if (windows) comfort.push(`${windows} חלונות חשמל`)
  for (const [k] of [...SAFETY, ...COMFORT]) used.add(k)
  used.add('mispar_halonot_hashmal')

  /* ---- spec ---- */
  const spec: Row[] = []
  const add = (label: string, value: string | undefined, hint?: string) => {
    if (value) spec.push({ label, value, hint })
  }
  const cc = num(take(['nefah_manoa', 'nefach_manoa']))
  add('נפח מנוע', cc ? `${thousands(cc)} סמ״ק` : undefined)
  const hp = num(take(['koah_sus']))
  const kw = num(take(['hespek']))
  add('הספק', hp ? `${hp} כ״ס` : kw ? `${kw} קו״ט` : undefined)
  add('דלק', take(['sug_delek_nm', 'delek_nm']))
  const tech = take(['technologiat_hanaa_nm'])
  add('טכנולוגיית הנעה', tech && !/רגילה/.test(tech) ? tech : undefined)
  const auto = take(['automatic_ind'], [model])
  add('תיבת הילוכים', auto == null ? undefined : auto === '1' ? 'אוטומטית' : 'ידנית')
  const drive = take(['hanaa_nm'])
  add('הנעה', drive && !/לא ידוע/.test(drive) ? drive : undefined)
  add('מרכב', take(['merkav']))
  add('צבע', take(['tzeva_rechev']))
  add('דלתות', take(['mispar_dlatot']))
  add('מושבים', take(['mispar_moshavim']))
  add('כריות אוויר', take(['mispar_kariot_avir']))
  const safetyLevel = take(['ramat_eivzur_betihuty'])
  add('רמת אבזור בטיחותי', safetyLevel ? `${safetyLevel} מתוך 8` : undefined, 'סולם משרד התחבורה, גבוה = בטוח יותר')
  add('ניקוד בטיחות', take(['nikud_betihut']))
  add('קבוצת זיהום', take(['kvutzat_zihum']), 'סולם 1–15, נמוך = מזהם פחות')
  const co2 = num(take(['CO2_WLTP', 'kamut_CO2']))
  add('פליטת CO₂', co2 ? `${co2} ג׳/ק״מ` : undefined)
  const tow = num(take(['kosher_grira_im_blamim']))
  add('כושר גרירה', tow ? `${thousands(tow)} ק״ג` : undefined)
  const weight = num(take(['mishkal_kolel']))
  add('משקל כולל', weight ? `${thousands(weight)} ק״ג` : undefined)
  const front = take(['zmig_kidmi', 'mida_zmig_kidmi'])
  const rear = take(['zmig_ahori', 'mida_zmig_ahori'])
  add('צמיגים', front ? (rear && rear.replace(/\s/g, '') !== front.replace(/\s/g, '') ? `${front} / ${rear}` : front) : undefined)
  add('וו גרירה', take(['grira_nm']))
  if (report.onRoad && report.onRoad.active > 0)
    add('מאותו דגם ושנה על הכביש', thousands(report.onRoad.active), 'כמה כאלה רשומים — משפיע על זמינות חלפים')
  for (const k of ['mivchan_acharon_dt', 'tokef_dt', 'moed_aliya_lakvish', 'rishum_rishon_dt', 'bitul_dt', 'baalut', 'mkoriut_nm', 'sug_yevu', 'mehir', 'shem_yevuan'])
    used.add(k)

  /* ---- dry data, last ---- */
  const dry: RowGroup[] = []
  const ident: Row[] = []
  const idAdd = (label: string, keys: string[], ltr = true, from: Record<string, unknown>[] = [m, model, h]) => {
    const v = take(keys, from)
    if (v) ident.push({ label, value: v, ltr })
  }
  idAdd('מספר שלדה (VIN)', ['misgeret', 'shilda', 'mispar_shilda'])
  idAdd('מספר מנוע', ['mispar_manoa'])
  idAdd('דגם מנוע', ['degem_manoa'])
  idAdd('קוד הדגם', ['degem_nm'])
  idAdd('יצרן ברישוי', ['tozeret_nm'], false)
  idAdd('ארץ ייצור', ['tozeret_eretz_nm'], false)
  if (report.price?.importer) ident.push({ label: 'יבואן', value: report.price.importer })
  idAdd('סוג רכב', ['sug_rechev_nm'], false)
  idAdd('מספר דגם', ['degem_cd'])
  idAdd('קוד יצרן', ['tozeret_cd'])
  idAdd('סוג דגם', ['sug_degem'])
  idAdd('הוראת רישום', ['horaat_rishum'])
  if (cancelledAt) ident.push({ label: 'תאריך ביטול', value: dmy(cancelledAt) })
  if (ident.length) dry.push({ title: 'זיהוי ורישום', rows: ident })

  if (report.vinDecode) {
    // the model-year letter isn't standard outside North America: the registry's year is the real one
    const rows = VIN_FIELDS.filter(([k]) => k !== 'ModelYear')
      .map(([k, label]) => ({ label, value: report.vinDecode![k] ?? '', ltr: true }))
      .filter((r) => r.value)
    if (rows.length) dry.push({ title: 'פענוח מספר השלדה', subtitle: 'נתוני יצרן בינלאומיים (NHTSA)', rows })
  }

  // whatever no section above showed, per source — nothing is thrown away
  const seen = new Set<string>()
  const leftovers = (rec: Record<string, unknown>): Row[] =>
    Object.entries(rec)
      .filter(([k, v]) => !SKIP.test(k) && !used.has(k) && !isEmpty(v) && !/^לא ידוע/.test(String(v).trim()) && !seen.has(k))
      // a 0/1 flag says something only when it is set
      .filter(([k, v]) => !/_ind$/.test(k) || flag(v))
      .map(([k, v]) => {
        seen.add(k)
        const value = /_ind$/.test(k) ? 'יש' : String(v).trim()
        return { label: LABELS[k] ?? prettifyKey(k), value, ltr: /^[\w\s./-]+$/.test(value) && /[A-Za-z0-9]/.test(value) }
      })
  for (const x of report.hits) {
    if (x.source.kind === 'owners' || x.source.kind === 'recall') continue
    const rows = leftovers(x.record)
    if (rows.length) dry.push({ title: 'עוד מהמאגר', subtitle: x.source.title, rows })
  }
  if (report.model) {
    const rows = leftovers(report.model)
    if (rows.length) dry.push({ title: 'עוד על הדגם', subtitle: 'מפרט WLTP של משרד התחבורה', rows })
  }

  return {
    title,
    subtitle,
    year,
    status,
    facts,
    flags: flags.sort((a, b) => FLAG_ORDER[a.tone] - FLAG_ORDER[b.tone]),
    owners: ownerRows,
    historyCovered,
    safety,
    comfort,
    spec,
    dry,
  }
}

const FLAG_ORDER: Record<Flag['tone'], number> = { danger: 0, warn: 1, info: 2, ok: 3 }

/** A row any app can show for a date string from the registry. */
export function formatRegistryDate(v: unknown): string | undefined {
  const d = parseDate(v)
  return d ? dmy(d) : undefined
}
