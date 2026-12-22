import { useRouter } from 'expo-router'
import { FileText, Fuel, Shield, Wrench, type LucideIcon } from 'lucide-react-native'
import { useMemo, type ReactNode } from 'react'
import type { Car, CarDocument, ExpenseRecord, InsuranceRecord, ServiceRecord } from '@shared/types'
import { formatDate, formatMoney, formatNumber } from '@shared/utils'
import { useLiveSub } from '../../data/live'
import { Text } from '../../ui'
import { categoryLabel } from '../expenses/ExpenseSheet'

export interface ActivityItem {
  key: string
  at: string
  icon: LucideIcon
  title: string
  subtitle: string
  note?: string
  trailing?: ReactNode
  onPress: () => void
  onLongPress?: () => void
}

type Live<T> = { items: T[]; loading: boolean }

/**
 * Everything that happened to a car, newest first, whatever it was: services,
 * policies, documents and running costs. A tap opens the record's own editor.
 */
export function useActivity(
  car: Car | null | undefined,
  live: {
    services: Live<ServiceRecord>
    insurances: Live<InsuranceRecord>
    documents: Live<CarDocument>
    expenses: Live<ExpenseRecord>
  },
  on: {
    expense: (e: ExpenseRecord) => void
    serviceActions?: (s: ServiceRecord) => void
    policyActions?: (p: InsuranceRecord) => void
  },
): { items: ActivityItem[]; loading: boolean } {
  const router = useRouter()
  const { services, insurances, documents, expenses } = live
  const items = useMemo(() => {
    if (!car) return []
    const id = car.id
    const out: ActivityItem[] = []
    for (const s of services.items)
      out.push({
        key: `s:${s.id}`,
        at: s.date,
        icon: Wrench,
        title: s.title || 'טיפול',
        subtitle: [formatDate(s.date), s.garage, s.odometer != null ? `${formatNumber(s.odometer)} ק״מ` : null].filter(Boolean).join(' · '),
        note: s.notes,
        trailing: s.cost != null ? <Text variant="label">{formatMoney(s.cost)}</Text> : undefined,
        onPress: () => router.push({ pathname: '/car/[id]/service-edit', params: { id, rid: s.id } }),
        onLongPress: on.serviceActions && (() => on.serviceActions?.(s)),
      })
    for (const d of documents.items) {
      const at = new Date(d.createdAt).toISOString().slice(0, 10)
      out.push({
        key: `d:${d.id}`,
        at,
        icon: FileText,
        title: d.title,
        subtitle: `${d.category || 'ללא קטגוריה'} · נוסף ${formatDate(at)}`,
        onPress: () => router.push({ pathname: '/car/[id]/documents', params: { id, tab: d.category || undefined } }),
      })
    }
    for (const p of insurances.items) {
      if (!p.startDate) continue
      out.push({
        key: `i:${p.id}`,
        at: p.startDate,
        icon: Shield,
        title: `ביטוח ${p.kind}${p.company ? ` · ${p.company}` : ''}`,
        subtitle: [`מ-${formatDate(p.startDate)} עד ${formatDate(p.endDate)}`, p.policyNumber && `פוליסה ${p.policyNumber}`]
          .filter(Boolean)
          .join(' · '),
        note: p.notes,
        trailing: p.cost != null ? <Text variant="label">{formatMoney(p.cost)}</Text> : undefined,
        onPress: () => router.push({ pathname: '/car/[id]/insurance-edit', params: { id, rid: p.id } }),
        onLongPress: on.policyActions && (() => on.policyActions?.(p)),
      })
    }
    for (const e of expenses.items) {
      const kind = categoryLabel(e.category, car)
      out.push({
        key: `e:${e.id}`,
        at: e.date,
        icon: Fuel,
        title: e.note || kind,
        subtitle: [formatDate(e.date), e.note ? kind : null, e.odometer ? `${formatNumber(e.odometer)} ק״מ` : null].filter(Boolean).join(' · '),
        trailing: <Text variant="label">{formatMoney(e.amount)}</Text>,
        onPress: () => on.expense(e),
      })
    }
    return out.sort((a, b) => b.at.localeCompare(a.at))
    // `on` is rebuilt every render; its handlers only read state when called
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [car, services.items, documents.items, insurances.items, expenses.items, router])
  const loading = services.loading || insurances.loading || documents.loading || expenses.loading
  return { items, loading }
}

/** The four collections a car's activity is made of, from the shared store. */
export function useCarRecords(carId: string | undefined) {
  return {
    services: useLiveSub<ServiceRecord>(carId, 'services'),
    insurances: useLiveSub<InsuranceRecord>(carId, 'insurances'),
    documents: useLiveSub<CarDocument>(carId, 'documents'),
    expenses: useLiveSub<ExpenseRecord>(carId, 'expenses'),
  }
}
