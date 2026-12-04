import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { useGarage } from '../../data/CarsProvider'
import { useLiveRecord, type Sub } from '../../data/live'

/** /car/[id]/…-edit?rid=… — the car and, when editing, the record. */
export function useRecordParam<T extends { id: string }>(sub: Sub) {
  const { id, rid } = useLocalSearchParams<{ id: string; rid?: string }>()
  const { carById, loading: carsLoading } = useGarage()
  // read from the shared rows: opened from a list or home, the record is
  // already in memory and the editor shows it in its first frame
  const live = useLiveRecord<T>(id, sub, rid)
  // hold on to the record once seen, so deleting it doesn't flash "not found"
  // under the editor while it closes
  const [held, setHeld] = useState<T | undefined>(undefined)
  if (live.record && !held) setHeld(live.record)
  const record = held ?? live.record
  return {
    carId: id,
    car: carById(id),
    record,
    loading: carsLoading || (Boolean(rid) && !record && live.loading),
    missing: Boolean(rid) && !record && !live.loading,
  }
}
