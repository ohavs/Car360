import { formatPlate } from '@shared/utils'
import { PAID_CHECKS, type Insights } from '@shared/vehicleInsights'
import type { VehicleReport } from '@shared/vehicleReport'
import { paletteColors } from '../../theme/palettes'

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

// paper is always light: the classic light palette, whatever the app's theme
const paper = paletteColors('classic', false)
const TONE: Record<string, string> = {
  ok: paper.success,
  warn: paper.warning,
  danger: paper.danger,
  neutral: paper.onSurface,
  info: paper.onSurfaceVariant,
}

const table = (rows: { label: string; value: string }[]) =>
  `<table>${rows.map((r) => `<tr><td>${esc(r.label)}</td><td>${esc(r.value)}</td></tr>`).join('')}</table>`

/** The report as a printable page, in the same order as on screen: what
 *  matters first, the dry data last. (A printed page, so its colours are its own.) */
export function reportHtml(report: VehicleReport, ins: Insights): string {
  const facts = ins.facts
    .map(
      (f) =>
        `<div class="fact"><div class="fl">${esc(f.label)}</div><div class="fv" style="color:${TONE[f.tone]}">${esc(f.value)}</div>${
          f.detail ? `<div class="fd">${esc(f.detail)}</div>` : ''
        }</div>`,
    )
    .join('')
  const flags = ins.flags.length
    ? `<h2>שימו לב</h2>${ins.flags
        .map((f) => `<div class="flag"><b style="color:${TONE[f.tone]}">${esc(f.title)}</b>${f.detail ? ` — ${esc(f.detail)}` : ''}</div>`)
        .join('')}`
    : ''
  const owners = ins.owners.length
    ? `<h2>היסטוריית בעלויות</h2>${table(ins.owners.map((o) => ({ label: `${o.label} · ${o.type}`, value: `${o.period}${o.length ? ` (${o.length})` : ''}` })))}`
    : ''
  const recalls = report.recalls.length
    ? `<h2>ריקולים פתוחים</h2>${report.recalls
        .map(
          (r) =>
            `<div class="flag"><b style="color:${TONE.danger}">${esc(r.category ?? 'ריקול')}</b> — ${esc(r.description ?? '')}${
              r.fix ? ` · תיקון: ${esc(r.fix)}` : ''
            }${r.importer ? ` · ${esc(r.importer)}` : ''}${r.phone ? ` ${esc(r.phone)}` : ''}</div>`,
        )
        .join('')}`
    : ''
  const equipment = [...ins.safety, ...ins.comfort]
  const spec = ins.spec.length ? `<h2>מפרט ובטיחות</h2>${table(ins.spec)}${equipment.length ? `<p class="eq">${equipment.map(esc).join(' · ')}</p>` : ''}` : ''
  const paid = `<h2>מה עוד לבדוק לפני קנייה</h2>${PAID_CHECKS.map(
    (c) => `<div class="flag"><b>${esc(c.title)}</b> — ${esc(c.covers)} ${esc(c.provider)}, ${esc(c.price)}. נדרש: ${esc(c.needs)}.</div>`,
  ).join('')}`
  const dry = ins.dry.length
    ? `<h2 class="dry">נתונים יבשים</h2>${ins.dry.map((g) => `<h3>${esc(g.title)}${g.subtitle ? ` · ${esc(g.subtitle)}` : ''}</h3>${table(g.rows)}`).join('')}`
    : ''

  return `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><style>
  @page { margin: 16mm 14mm; }
  body { font-family: 'Heebo', Arial, sans-serif; color: #111; font-size: 12px; }
  h1 { font-size: 24px; font-weight: 900; margin: 0; }
  .sub { color: #555; font-weight: 700; margin-top: 2px; }
  .plate { display: inline-block; background: #fcd34d; border: 2px solid #111; border-radius: 6px; padding: 2px 10px;
           font-weight: 900; font-size: 18px; letter-spacing: .12em; direction: ltr; margin-top: 6px; }
  .status { display: inline-block; margin-inline-start: 8px; font-weight: 900; }
  h2 { font-size: 14px; font-weight: 900; margin: 18px 0 6px; border-bottom: 1px solid #ccc; padding-bottom: 3px; page-break-after: avoid; }
  h2.dry { color: #666; }
  h3 { font-size: 11px; font-weight: 800; color: #666; margin: 10px 0 2px; }
  .facts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 14px; }
  .fact { width: calc(25% - 6px); box-sizing: border-box; border: 1px solid #e5e7eb; border-radius: 8px; padding: 6px 8px; page-break-inside: avoid; }
  .fl { color: #666; font-size: 10px; font-weight: 700; }
  .fv { font-size: 15px; font-weight: 900; }
  .fd { color: #666; font-size: 10px; }
  .flag { margin: 3px 0; page-break-inside: avoid; }
  .eq { color: #444; font-size: 11px; }
  table { width: 100%; border-collapse: collapse; }
  td { border-bottom: 1px solid #eee; padding: 4px; vertical-align: top; }
  td:first-child { color: #666; width: 40%; }
  td:last-child { font-weight: 700; }
  footer { margin-top: 22px; color: #888; font-size: 10px; }
</style></head><body>
<div style="font-size:10px;font-weight:700;letter-spacing:.15em;color:#666">CAR360 · דוח רכב</div>
<h1>${esc(ins.title)}</h1>${ins.subtitle ? `<div class="sub">${esc(ins.subtitle)}</div>` : ''}
<span class="plate">${esc(formatPlate(report.plate))}</span><span class="status" style="color:${TONE[ins.status.tone]}">${esc(ins.status.label)}</span>
<div class="facts">${facts}</div>
${flags}${recalls}${owners}${spec}${paid}${dry}
<footer>הנתונים ממאגרי משרד התחבורה (data.gov.il) ו-NHTSA, כפי שהם רשומים. אינו תחליף לבדיקה במכון מורשה.</footer>
</body></html>`
}
