import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { Car } from '@shared/types'
import { useAuth } from '../features/auth/AuthProvider'
import { useCars } from '../features/cars/useCars'
import { readPref, writePref } from '../lib/storage'

interface CarsState {
  /** the cars in use — archived (sold) ones are left out */
  cars: Car[]
  /** every car, archived ones included (the garage screen) */
  allCars: Car[]
  loading: boolean
  error: boolean
  /** the car the home screen shows and "add" actions apply to */
  activeCar: Car | null
  setActiveCarId: (id: string) => void
  carById: (id: string | undefined) => Car | undefined
  /** what the signed-in user may do with a car */
  roleOf: (car: Car | undefined) => CarRole
  /** may add, change and delete things of this car (owner or editor) */
  canEdit: (carId: string | undefined) => boolean
}

/** owner · shared to edit · shared to look only */
export type CarRole = 'owner' | 'edit' | 'view'

/** The role of `email` (lower-case) on a car shared with it. */
export const shareRole = (car: Car, email: string): Exclude<CarRole, 'owner'> => (car.viewers?.includes(email) ? 'view' : 'edit')

const CarsContext = createContext<CarsState | null>(null)

export function CarsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { cars: allCars, loading, error } = useCars(user)
  const cars = useMemo(() => allCars.filter((c) => !c.archived), [allCars])
  const [activeId, setActiveId] = useState<string | null>(() => readPref<string | null>('activeCar', null))

  const setActiveCarId = useCallback((id: string) => {
    setActiveId(id)
    writePref('activeCar', id)
  }, [])

  // a stable lookup: screens that take carById as a dependency don't redo
  // their work on every unrelated render
  const byId = useMemo(() => new Map(allCars.map((c) => [c.id, c])), [allCars])
  const carById = useCallback((id: string | undefined) => (id ? byId.get(id) : undefined), [byId])
  const uid = user?.uid
  const email = user?.email.toLowerCase() ?? ''
  const roleOf = useCallback(
    (car: Car | undefined): CarRole => (!car || car.ownerId === uid ? 'owner' : shareRole(car, email)),
    [uid, email],
  )
  // while a car is still loading there is nothing to edit yet - and nothing to
  // hide: a car that isn't known is treated as the user's own
  const canEdit = useCallback((id: string | undefined) => roleOf(carById(id)) !== 'view', [roleOf, carById])

  const value = useMemo<CarsState>(
    () => ({
      cars,
      allCars,
      loading,
      error,
      // a remembered car that no longer exists falls back to the first one
      activeCar: cars.find((c) => c.id === activeId) ?? cars[0] ?? null,
      setActiveCarId,
      carById,
      roleOf,
      canEdit,
    }),
    [cars, allCars, loading, error, activeId, setActiveCarId, carById, roleOf, canEdit],
  )
  return <CarsContext.Provider value={value}>{children}</CarsContext.Provider>
}

export function useGarage(): CarsState {
  const ctx = useContext(CarsContext)
  if (!ctx) throw new Error('useGarage must be used inside CarsProvider')
  return ctx
}
