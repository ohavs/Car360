import { Image } from 'expo-image'
import { Camera, FileType2, Images, ScanLine } from 'lucide-react-native'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { DEFAULT_DOCUMENT_CATEGORIES, INSURANCE_CATEGORY, type CarDocument } from '@shared/types'
import { newId } from '@shared/utils'
import { useGarage } from '../../data/CarsProvider'
import { deleteImage, isLocal, pickErrorMessage, pickImages, storeDocumentImage, type PickSource } from '../../data/images'
import { deleteRecord, saveRecord } from '../../data/mutations'
import { useTheme } from '../../theme/ThemeProvider'
import { radius, space } from '../../theme/tokens'
import { Button, FieldGroup, InputRow, Text, TileStrip, Touchable, useSnackbar } from '../../ui'
import { FormSheet, useEditMode, useLocalSheet, useSaver } from '../forms/FormSheet'
import { isDirty } from '../../lib/dirty'

/** Add a document (photo first, then name and category) or edit one. */
export function DocumentSheet({
  carId,
  doc,
  onClose,
  startEditing = false,
  defaultCategory,
}: {
  carId: string
  /** undefined: a new document */
  doc?: CarDocument
  onClose: () => void
  /** reached from a pencil already: open straight into editing */
  startEditing?: boolean
  /** a new document's category (the tab it was added from) */
  defaultCategory?: string
}) {
  const { colors } = useTheme()
  const snack = useSnackbar()
  const sheet = useLocalSheet(onClose)
  const mode = useEditMode(!doc || startEditing)
  // the car's own categories; the insurance one is always there
  const own = useGarage().carById(carId)?.docCategories ?? DEFAULT_DOCUMENT_CATEGORIES
  const categories = [INSURANCE_CATEGORY, ...own]
  const [start] = useState<CarDocument>(
    () => doc ?? { id: newId(), carId, title: '', category: defaultCategory ?? own[0] ?? INSURANCE_CATEGORY, imageUrl: '', createdAt: 0, updatedAt: 0 },
  )
  const [draft, setDraft] = useState(start)
  const { saving, run } = useSaver()
  const [error, setError] = useState<string | null>(null)
  const dirty = isDirty(draft, start)

  // a multi-page PDF: the first page is this document, the rest become
  // "<name> · עמ׳ 2/3"… next to it
  const [morePages, setMorePages] = useState<string[]>([])

  const pick = async (source: PickSource) => {
    try {
      const [uri, ...rest] = await pickImages(source, !doc && source === 'pdf')
      if (uri) {
        setDraft((d) => ({ ...d, imageUrl: uri }))
        setMorePages(rest)
        setError(null)
      }
    } catch (e) {
      snack(pickErrorMessage(e), { tone: 'error' })
    }
  }

  const save = () => {
    if (!draft.imageUrl) return setError('צלמו או בחרו תמונה של המסמך')
    void run(async () => {
      const now = Date.now()
      const stored = isLocal(draft.imageUrl)
        ? await storeDocumentImage(draft.imageUrl, carId, draft.id)
        : { imageUrl: draft.imageUrl, thumbUrl: draft.thumbUrl }
      const imageUrl = stored.imageUrl
      await saveRecord('documents', {
        ...draft,
        ...stored,
        title: draft.title.trim() || draft.category || 'מסמך',
        createdAt: draft.createdAt || now,
        updatedAt: now,
      })
      if (doc?.imageUrl && doc.imageUrl !== imageUrl) {
        void deleteImage(doc.imageUrl)
        if (doc.thumbUrl && doc.thumbUrl !== doc.imageUrl) void deleteImage(doc.thumbUrl)
      }
      const title = draft.title.trim() || draft.category || 'מסמך'
      const total = morePages.length + 1
      for (const [i, page] of morePages.entries()) {
        const id = newId()
        const pageImages = await storeDocumentImage(page, carId, id)
        await saveRecord('documents', {
          id,
          carId,
          category: draft.category,
          title: `${title} · עמ׳ ${i + 2}/${total}`,
          ...pageImages,
          createdAt: now - i - 1,
          updatedAt: now,
        })
      }
      snack(doc ? 'המסמך עודכן' : total > 1 ? `המסמך נשמר (${total} עמודים)` : 'המסמך נשמר', { tone: 'success' })
      sheet.close()
    })
  }

  const remove = () =>
    void run(async () => {
      await deleteRecord('documents', start)
      snack('המסמך נמחק', { tone: 'info' })
      sheet.close()
    }, 'המחיקה נכשלה')

  const name = draft.title.trim() || draft.category || 'מסמך'
  const pages = morePages.length + 1
  const saveLabel = `${doc ? 'שמירת' : 'הוספת'} ${name}${pages > 1 ? ` · ${pages} עמודים` : ''}`

  return (
    <FormSheet
      route={sheet}
      mode={mode}
      carId={carId}
      size="auto"
      title={doc ? (mode.editing ? 'עריכת מסמך' : 'מסמך') : 'מסמך חדש'}
      dirty={dirty}
      saving={saving}
      saveLabel={saveLabel}
      saveHint={error}
      onSave={save}
      onDelete={doc ? remove : undefined}
      deleteTitle="למחוק את המסמך?"
      deleteMessage={`"${start.title}" יימחק. אי אפשר לשחזר.`}
    >
      {draft.imageUrl ? (
        <Touchable
          feedback="scale"
          onPress={() => void pick('library')}
          disabled={!mode.editing}
          accessibilityLabel="החלפת התמונה"
          style={[styles.preview, { backgroundColor: colors.surfaceContainer }]}
        >
          <Image source={draft.imageUrl} style={styles.image} contentFit="contain" />
        </Touchable>
      ) : (
        <View style={styles.pickerColumn}>
          <Button label="סריקת מסמך" icon={ScanLine} size="large" onPress={() => void pick('scan')} />
          <View style={styles.pickers}>
            <Button label="צילום" icon={Camera} variant="tonal" onPress={() => void pick('camera')} style={styles.flex} />
            <Button label="מהגלריה" icon={Images} variant="outlined" onPress={() => void pick('library')} style={styles.flex} />
          </View>
          <Button label="קובץ PDF" icon={FileType2} variant="text" onPress={() => void pick('pdf')} />
        </View>
      )}
      {draft.imageUrl && morePages.length > 0 ? (
        <Text variant="caption" tone="muted" align="center">
          ועוד {morePages.length} עמודים מה-PDF — יישמרו כמסמכים נפרדים
        </Text>
      ) : null}
      <TileStrip
        tiles={categories.map((c) => ({ value: c, label: c }))}
        selected={draft.category}
        onSelect={(category) => setDraft((d) => ({ ...d, category }))}
      />
      <FieldGroup>
        <InputRow label="שם המסמך" placeholder={draft.category || 'מסמך'} value={draft.title} onChangeText={(title) => setDraft((d) => ({ ...d, title }))} />
      </FieldGroup>
    </FormSheet>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pickers: { flexDirection: 'row', gap: space.md },
  pickerColumn: { gap: space.md },
  preview: { height: 220, borderRadius: radius.card, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
})
