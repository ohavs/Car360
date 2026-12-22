import { CarFront, FileText } from 'lucide-react-native'
import { useState } from 'react'
import { carDisplayName } from '@shared/reminders'
import { useGarage } from '../../data/CarsProvider'
import { useCarDocuments } from '../../features/documents/useCarDocuments'
import { radius } from '../../theme/tokens'
import { ActionSheet, AppBar, EmptyState, IconButton, Screen, Skeleton } from '../../ui'

/** The active car's documents, right away. With more than one car, a car
 *  button in the app bar switches it (also on the home screen). */
export default function DocumentsTab() {
  const { cars, loading, activeCar, setActiveCarId } = useGarage()
  // the chosen tab carries over to another car when it has one by that name
  const docs = useCarDocuments(activeCar?.id)
  const [picking, setPicking] = useState(false)

  return (
    <Screen
      header={
        <>
          <AppBar
            title="מסמכים"
            subtitle={activeCar ? carDisplayName(activeCar) : undefined}
            actions={
              <>
                {docs.actions}
                {cars.length > 1 && <IconButton icon={CarFront} label="החלפת רכב" onPress={() => setPicking(true)} />}
              </>
            }
          />
          {docs.tabs}
        </>
      }
      fab={docs.fab}
    >
      {loading ? (
        <Skeleton height={180} radius={radius.card} />
      ) : !activeCar ? (
        <EmptyState icon={FileText} title="עוד אין רכבים" subtitle="הוסיפו רכב כדי לשמור מסמכים" />
      ) : (
        docs.content
      )}
      {picking && (
        <ActionSheet
          title="המסמכים של…"
          onClose={() => setPicking(false)}
          actions={cars.map((c) => ({
            icon: CarFront,
            label: carDisplayName(c),
            subtitle: c.id === activeCar?.id ? 'מוצג עכשיו' : undefined,
            onPress: () => setActiveCarId(c.id),
          }))}
        />
      )}
    </Screen>
  )
}
