import { Plus } from 'lucide-react-native'
import { useState } from 'react'
import { carDisplayName } from '@shared/reminders'
import type { ExpenseRecord } from '@shared/types'
import { useGarage } from '../../../data/CarsProvider'
import { useCarParam } from '../../../features/cars/useCarParam'
import { ExpensesOverview } from '../../../features/expenses/ExpensesOverview'
import { ExpenseSheet } from '../../../features/expenses/ExpenseSheet'
import { useCarRecords } from '../../../features/home/activity'
import { AppBar, FAB, Screen } from '../../../ui'

/** What the car costs, with the editor for one expense as a sheet over it. */
export default function ExpensesScreen() {
  const { id, car } = useCarParam()
  const { services, insurances, expenses } = useCarRecords(id)
  const editable = useGarage().canEdit(id)
  // null: closed · 'new' · an expense to edit
  const [editing, setEditing] = useState<ExpenseRecord | 'new' | null>(null)

  return (
    <Screen
      header={<AppBar title="הוצאות" subtitle={car ? carDisplayName(car) : undefined} back />}
      fab={car && editable ? <FAB icon={Plus} label="הוצאה חדשה" onPress={() => setEditing('new')} /> : undefined}
    >
      {car && <ExpensesOverview car={car} services={services} insurances={insurances} expenses={expenses} onEdit={setEditing} />}
      {editing && car && (
        <ExpenseSheet key={editing === 'new' ? 'new' : editing.id} car={car} expense={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />
      )}
    </Screen>
  )
}
