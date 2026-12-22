import { useMemo } from 'react'
import { deriveReminders } from '@shared/reminders'
import { INSURANCE_CATEGORY, type Car, type CustomReminder, type DerivedReminder, type ExpenseRecord, type InsuranceRecord, type ServiceRecord } from '@shared/types'
import { useLiveMany } from './live'

// expenses carry odometer readings for the km-based service estimate
const SUBS = ['insurances', 'services', 'reminders', 'expenses'] as const

/** Every derived reminder across the given cars, live. Reads the shared
 *  listeners (data/live), so home and the lists don't open their own. */
export function useAllReminders(cars: Car[]): {
  reminders: DerivedReminder[]
  /** the user's own reminders, done ones included (for editing) */
  customs: CustomReminder[]
  loading: boolean
} {
  // keyed by the ids, not the array: a car's edit must not reopen listeners
  const joined = cars.map((c) => c.id).join(',')
  const ids = useMemo(() => (joined ? joined.split(',') : []), [joined])
  const { byCar, loading } = useLiveMany(ids, SUBS)

  return useMemo(() => {
    const reminders = cars
      .flatMap((car) => {
        const r = byCar[car.id] ?? {}
        return deriveReminders(car, {
          insurances: (r.insurances ?? []) as InsuranceRecord[],
          services: (r.services ?? []) as ServiceRecord[],
          reminders: (r.reminders ?? []) as CustomReminder[],
          expenses: (r.expenses ?? []) as ExpenseRecord[],
        })
      })
      .sort((a, b) => a.daysLeft - b.daysLeft)
    const customs = cars.flatMap((car) => (byCar[car.id]?.reminders ?? []) as CustomReminder[])
    return { reminders, customs, loading }
  }, [cars, byCar, loading])
}

/** A car's policies: the insurance tab of its documents. */
export const insuranceRoute = (carId: string) => `/car/${carId}/documents?tab=${encodeURIComponent(INSURANCE_CATEGORY)}`

/** Where a reminder is dealt with, so one tap lands on the right screen. */
export function routeForReminder(r: DerivedReminder): string {
  switch (r.source) {
    case 'insurance':
      return insuranceRoute(r.carId)
    case 'service':
      return `/car/${r.carId}/services`
    case 'custom':
      return '/reminders'
    default:
      return `/car/${r.carId}`
  }
}
