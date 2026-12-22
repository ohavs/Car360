import { useLocalSearchParams } from 'expo-router'
import { carDisplayName } from '@shared/reminders'
import { useCarParam } from '../../../features/cars/useCarParam'
import { useCarDocuments } from '../../../features/documents/useCarDocuments'
import { AppBar, Screen } from '../../../ui'

/** A car's documents and policies, in tabs (?tab= opens one, e.g. ביטוח). */
export default function CarDocumentsScreen() {
  const { id, car } = useCarParam()
  const { tab } = useLocalSearchParams<{ tab?: string }>()
  const docs = useCarDocuments(id, tab)
  return (
    <Screen
      header={
        <>
          <AppBar title="מסמכים" subtitle={car ? carDisplayName(car) : undefined} back actions={docs.actions} />
          {docs.tabs}
        </>
      }
      fab={docs.fab}
    >
      {docs.content}
    </Screen>
  )
}
