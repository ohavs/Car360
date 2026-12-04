import type { CarDocument, ExpenseRecord, InsuranceRecord, ServiceRecord } from '@shared/types'
import { agoLabel, daysUntil, formatDate, formatMoney, todayISO } from '@shared/utils'
import { useMemo } from 'react'
import type { Colors } from '../../theme/palettes'

type Live<T> = { items: T[]; loading: boolean }

/**
 * What each home tile says before it is opened: the last service, until when
 * the car is insured, how many documents, what this month cost.
 */
export function useTileFacts({
  services,
  insurances,
  documents,
  expenses,
}: {
  services: Live<ServiceRecord>
  insurances: Live<InsuranceRecord>
  documents: Live<CarDocument>
  expenses: Live<ExpenseRecord>
}) {
  const servicesFact = useMemo(() => {
    if (services.loading && services.items.length === 0) return undefined
    let last = ''
    for (const s of services.items) if (s.date > last) last = s.date
    return last ? `אחרון ${agoLabel(last)}` : 'עוד אין'
  }, [services.items, services.loading])

  const insurance = useMemo((): { text?: string; tone?: keyof Colors } => {
    if (insurances.loading && insurances.items.length === 0) return {}
    if (insurances.items.length === 0) return { text: 'עוד אין' }
    const today = todayISO()
    // the soonest end among the policies in force is when something must be done
    let end = ''
    for (const p of insurances.items) if (p.endDate && p.endDate >= today && (!end || p.endDate < end)) end = p.endDate
    if (!end) return { text: 'אין ביטוח בתוקף', tone: 'danger' }
    return { text: `עד ${formatDate(end)}`, tone: daysUntil(end) <= 30 ? 'warning' : 'muted' }
  }, [insurances.items, insurances.loading])

  const documentsFact = useMemo(() => {
    if (documents.loading && documents.items.length === 0) return undefined
    const n = documents.items.length
    return n === 0 ? 'עוד אין' : n === 1 ? 'מסמך אחד' : `${n} מסמכים`
  }, [documents.items, documents.loading])

  const expensesFact = useMemo(() => {
    if (expenses.loading && expenses.items.length === 0) return undefined
    const month = todayISO().slice(0, 7)
    let sum = 0
    for (const e of expenses.items) if (e.date.startsWith(month)) sum += e.amount
    return sum > 0 ? `${formatMoney(sum)} החודש` : 'אין החודש'
  }, [expenses.items, expenses.loading])

  return { services: servicesFact, insurance, documents: documentsFact, expenses: expensesFact }
}
