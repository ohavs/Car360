import * as Clipboard from 'expo-clipboard'
import {
  AlertTriangle,
  ChevronLeft,
  FileDown,
  FileText,
  Globe,
  History,
  Info,
  Landmark,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Wrench,
  type LucideIcon,
} from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { buildInsights, formatRegistryDate, PAID_CHECKS, type Flag, type Insights, type KeyFact } from '@shared/vehicleInsights'
import type { RecallRecord, VehicleReport } from '@shared/vehicleReport'
import type { Colors } from '../../theme/palettes'
import { useTheme } from '../../theme/ThemeProvider'
import { badge, radius, space } from '../../theme/tokens'
import { Appear, Button, Card, Plate, StatusChip, StatusDot, Text, Touchable, useSnackbar } from '../../ui'
import { ReportSection, Rows, SubHeading } from './ReportSection'
import { downloadReport, openDownloaded, reportFileName } from './downloadReport'
import { reportHtml } from './reportPdf'

const INK: Record<KeyFact['tone'], keyof Colors> = { ok: 'onSurface', neutral: 'onSurface', warn: 'warning', danger: 'danger' }

/** The report, most important first: who the car is, the facts a buyer
 *  decides on, what to watch out for — and the dry identifiers last. */
export function ReportBody({ report }: { report: VehicleReport }) {
  const ins = useMemo(() => buildInsights(report), [report])
  let i = 0
  return (
    <>
      <Appear index={i++}>
        <Hero report={report} ins={ins} />
      </Appear>
      <Appear index={i++}>
        <KeyFacts facts={ins.facts} />
      </Appear>
      {ins.flags.length > 0 && (
        <Appear index={i++}>
          <Flags flags={ins.flags} />
        </Appear>
      )}
      {report.recalls.length > 0 && (
        <Appear index={i++}>
          <Recalls recalls={report.recalls} />
        </Appear>
      )}
      {ins.owners.length > 0 && (
        <Appear index={i++}>
          <Owners ins={ins} />
        </Appear>
      )}
      <Appear index={i++}>
        <PaidChecks plate={report.plate} />
      </Appear>
      {(ins.spec.length > 0 || ins.safety.length > 0) && (
        <Appear index={i++}>
          <ReportSection icon={Wrench} title="מפרט ובטיחות" subtitle={ins.safety.length ? `${ins.safety.length} מערכות בטיחות` : undefined}>
            <Rows rows={ins.spec} />
            {ins.safety.length > 0 && <Equipment title="מערכות בטיחות" items={ins.safety} />}
            {ins.comfort.length > 0 && <Equipment title="נוחות" items={ins.comfort} />}
          </ReportSection>
        </Appear>
      )}
      {ins.dry.length > 0 && (
        <Appear index={i++}>
          <ReportSection
            icon={FileText}
            title="נתונים יבשים"
            subtitle="שלדה, מנוע, קודים, צמיגים ופענוח בינלאומי"
            count={ins.dry.reduce((n, g) => n + g.rows.length, 0)}
            collapsed
          >
            {ins.dry.map((g) => (
              <View key={`${g.title}${g.subtitle ?? ''}`}>
                <SubHeading title={g.title} subtitle={g.subtitle} />
                <Rows rows={g.rows} />
              </View>
            ))}
          </ReportSection>
        </Appear>
      )}
      <Text variant="caption" tone="muted">
        מקורות: משרד התחבורה (data.gov.il) — {report.matchedSources.length} מתוך {report.queriedCount} מאגרים החזירו נתונים
        {report.vinDecode ? ' · NHTSA' : ''}. הנתונים כפי שהם רשומים, ולא תחליף לבדיקה במכון מורשה.
      </Text>
    </>
  )
}

function Hero({ report, ins }: { report: VehicleReport; ins: Insights }) {
  const snack = useSnackbar()
  const [saving, setSaving] = useState(false)
  const download = async () => {
    setSaving(true)
    const name = reportFileName(ins, report.plate)
    try {
      const saved = await downloadReport(reportHtml(report, ins), name)
      if (saved) {
        snack(`נשמר בהורדות: ${name}`, {
          tone: 'success',
          action: {
            label: 'פתיחה',
            onPress: () => void openDownloaded(saved).catch(() => snack('אין בטלפון אפליקציה שפותחת PDF', { tone: 'error' })),
          },
        })
      }
    } catch {
      snack('שמירת הדוח נכשלה — נסו שוב', { tone: 'error' })
    } finally {
      setSaving(false)
    }
  }
  return (
    <Card style={styles.hero}>
      <View style={styles.heroTop}>
        <View style={styles.flex}>
          <Text variant="headline">{ins.title}</Text>
          {ins.subtitle ? (
            <Text variant="label" tone="muted">
              {ins.subtitle}
            </Text>
          ) : null}
        </View>
        <Plate plate={report.plate} />
      </View>
      <View style={styles.chips}>
        <StatusChip tone={ins.status.tone} label={ins.status.label} />
        {report.recalls.length > 0 && <StatusChip tone="danger" label="ריקול פתוח" />}
      </View>
      <Button label="הורדת הדוח (PDF)" icon={FileDown} variant="tonal" loading={saving} onPress={() => void download()} />
    </Card>
  )
}

/** The block a buyer reads first: km, hands, origin, test, recalls… */
function KeyFacts({ facts }: { facts: KeyFact[] }) {
  const { colors } = useTheme()
  const rows: KeyFact[][] = []
  for (let k = 0; k < facts.length; k += 2) rows.push(facts.slice(k, k + 2))
  return (
    <Card style={styles.facts}>
      <Text variant="title">לפני שקונים</Text>
      {rows.map((row, r) => (
        <View key={r} style={styles.factRow}>
          {row.map((f) => (
            <View key={f.id} style={[styles.fact, { backgroundColor: colors.surfaceContainer }]}>
              <View style={styles.factHead}>
                <StatusDot tone={f.tone} />
                <Text variant="caption" tone="onSurfaceVariant" numberOfLines={1} style={styles.flex}>
                  {f.label}
                </Text>
              </View>
              <Text variant="title" tone={INK[f.tone]} numberOfLines={2}>
                {f.value}
              </Text>
              {f.detail ? (
                <Text variant="caption" tone="muted" numberOfLines={3}>
                  {f.detail}
                </Text>
              ) : null}
            </View>
          ))}
          {row.length === 1 && <View style={styles.fact} />}
        </View>
      ))}
    </Card>
  )
}

const FLAG_LOOK: Record<Flag['tone'], [LucideIcon, keyof Colors, keyof Colors]> = {
  danger: [AlertTriangle, 'dangerContainer', 'danger'],
  warn: [AlertTriangle, 'warningContainer', 'warning'],
  info: [Info, 'surfaceContainer', 'onSurfaceVariant'],
  ok: [ShieldCheck, 'successContainer', 'success'],
}

function Flags({ flags }: { flags: Flag[] }) {
  const { colors } = useTheme()
  return (
    <Card padded={false}>
      <View style={styles.cardHead}>
        <Text variant="title">שימו לב</Text>
      </View>
      {flags.map((f, k) => {
        const [Icon, bg, fg] = FLAG_LOOK[f.tone]
        return (
          <View key={`${f.title}${k}`} style={[styles.line, { borderTopColor: colors.outline }]}>
            <View style={[styles.lineIcon, { backgroundColor: colors[bg] }]}>
              <Icon size={18} color={colors[fg]} strokeWidth={2.2} />
            </View>
            <View style={styles.flex}>
              <Text variant="bodyStrong">{f.title}</Text>
              {f.detail ? (
                <Text variant="caption" tone="muted">
                  {f.detail}
                </Text>
              ) : null}
            </View>
          </View>
        )
      })}
    </Card>
  )
}

function Recalls({ recalls }: { recalls: RecallRecord[] }) {
  const { colors } = useTheme()
  return (
    <Card padded={false}>
      <View style={styles.cardHead}>
        <Text variant="title">ריקולים פתוחים</Text>
        <Text variant="caption" tone="muted">
          תיקון בטיחות שהיצרן הודיע עליו ולא בוצע ברכב הזה. התיקון בחינם אצל היבואן.
        </Text>
      </View>
      {recalls.map((r, k) => {
        const opened = formatRegistryDate(r.opened)
        const website = r.website ? (/^https?:\/\//i.test(r.website) ? r.website : `https://${r.website}`) : undefined
        return (
          <View key={`${r.id ?? k}`} style={[styles.recall, { borderTopColor: colors.outline }]}>
            <View style={styles.recallHead}>
              <View style={[styles.lineIcon, { backgroundColor: colors.dangerContainer }]}>
                <AlertTriangle size={18} color={colors.danger} strokeWidth={2.2} />
              </View>
              <View style={styles.flex}>
                <Text variant="bodyStrong">{r.category ?? 'ריקול'}</Text>
                <Text variant="caption" tone="muted">
                  {[r.kind, opened ? `נפתח ב-${opened}` : null, r.fix ? `תיקון: ${r.fix}` : null].filter(Boolean).join(' · ')}
                </Text>
              </View>
            </View>
            {r.description ? <Text variant="body">{r.description.replace(/\s+/g, ' ')}</Text> : null}
            {r.importer ? (
              <Text variant="caption" tone="muted">
                יבואן: {r.importer}
              </Text>
            ) : null}
            {(r.phone || website) && (
              <View style={styles.chips}>
                {r.phone ? (
                  <Button label={`חיוג ${r.phone}`} icon={Phone} variant="tonal" onPress={() => void Linking.openURL(`tel:${r.phone!.replace(/[^\d*+]/g, '')}`)} />
                ) : null}
                {website ? <Button label="אתר היבואן" icon={Globe} variant="text" onPress={() => void Linking.openURL(website)} /> : null}
              </View>
            )}
          </View>
        )
      })}
    </Card>
  )
}

function Owners({ ins }: { ins: Insights }) {
  const { colors } = useTheme()
  const hands = ins.owners.filter((o) => !o.dealer).length
  return (
    <ReportSection
      icon={History}
      title="היסטוריית בעלויות"
      subtitle={`יד ${hands}${ins.owners.length > hands ? ` · ${ins.owners.length - hands} מעברים דרך סוחר` : ''} · מהישנה לחדשה`}
    >
      {ins.owners.map((o, k) => (
        <View key={k} style={[styles.owner, { borderTopColor: colors.outline }]}>
          <View style={[styles.ownerBadge, { backgroundColor: o.dealer ? colors.surfaceContainer : colors.primary }]}>
            <Text variant="overline" tone={o.dealer ? 'onSurfaceVariant' : 'onPrimary'}>
              {o.dealer ? 'סוחר' : o.label.replace('יד ', '')}
            </Text>
          </View>
          <View style={styles.flex}>
            <Text variant="bodyStrong">{o.dealer ? o.type : `${o.label} · ${o.type}`}</Text>
            <Text variant="caption" tone="muted">
              {[o.period, o.length].filter(Boolean).join(' · ')}
            </Text>
          </View>
          {o.current ? <StatusChip tone="neutral" label="נוכחי" /> : null}
        </View>
      ))}
    </ReportSection>
  )
}

const PAID_ICONS: Record<(typeof PAID_CHECKS)[number]['id'], LucideIcon> = {
  insurance: ShieldAlert,
  liens: Landmark,
  stolen: Siren,
}

/** What no open database answers by plate: checked at the official source. */
function PaidChecks({ plate }: { plate: string }) {
  const { colors } = useTheme()
  const snack = useSnackbar()
  const open = async (url: string) => {
    await Clipboard.setStringAsync(plate)
    snack('מספר הרישוי הועתק — הדביקו אותו באתר', { tone: 'info' })
    await Linking.openURL(url)
  }
  return (
    <Card padded={false}>
      <View style={styles.cardHead}>
        <Text variant="title">מה שהמאגרים הפתוחים לא מראים</Text>
        <Text variant="caption" tone="muted">
          תאונות, שעבודים וגניבה נבדקים רק מול הגוף הרשמי — זה מה שהדוחות בתשלום קונים בשבילכם. לחיצה מעתיקה את מספר הרישוי ופותחת את האתר.
        </Text>
      </View>
      {PAID_CHECKS.map((c) => {
        const Icon = PAID_ICONS[c.id]
        return (
          <Touchable
            key={c.id}
            feedback="ripple"
            onPress={() => void open(c.url)}
            accessibilityRole="link"
            accessibilityLabel={`${c.title}, ${c.provider}`}
            style={[styles.line, { borderTopColor: colors.outline }]}
          >
            <View style={[styles.lineIcon, { backgroundColor: colors.surfaceContainer }]}>
              <Icon size={18} color={colors.onSurface} strokeWidth={2} />
            </View>
            <View style={styles.flex}>
              <View style={styles.paidTitle}>
                <Text variant="bodyStrong" style={styles.flex}>
                  {c.title}
                </Text>
                <StatusChip tone={c.price === 'חינם' ? 'ok' : 'neutral'} label={c.price} />
              </View>
              <Text variant="caption" tone="onSurfaceVariant">
                {c.covers}
              </Text>
              <Text variant="caption" tone="muted">
                {c.provider} · נדרש: {c.needs}
              </Text>
            </View>
            <ChevronLeft size={18} color={colors.muted} />
          </Touchable>
        )
      })}
    </Card>
  )
}

function Equipment({ title, items }: { title: string; items: string[] }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.equipment, { borderTopColor: colors.outline }]}>
      <Text variant="label" tone="muted">
        {title}
      </Text>
      <View style={styles.chips}>
        {items.map((s) => (
          <StatusChip key={s} tone="neutral" label={s} />
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { gap: space.md },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  facts: { gap: space.sm },
  factRow: { flexDirection: 'row', gap: space.sm },
  fact: { flex: 1, borderRadius: radius.md, padding: space.md, gap: 2 },
  factHead: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  cardHead: { padding: space.lg, gap: space.xs },
  line: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  lineIcon: { width: badge.sm, height: badge.sm, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  recall: { gap: space.sm, padding: space.lg, borderTopWidth: StyleSheet.hairlineWidth },
  recallHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  owner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  ownerBadge: { minWidth: badge.sm, height: badge.sm, paddingHorizontal: space.xs, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  paidTitle: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  equipment: { gap: space.sm, padding: space.lg, borderTopWidth: StyleSheet.hairlineWidth },
})
