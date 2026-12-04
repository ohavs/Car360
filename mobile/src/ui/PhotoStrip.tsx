import { Image } from 'expo-image'
import { Camera, FileType2, ImagePlus, Images, ScanLine, X } from 'lucide-react-native'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { ScrollView } from 'react-native-gesture-handler'
import { pickImages, pickErrorMessage, type PickSource } from '../data/images'
import { useTheme } from '../theme/ThemeProvider'
import { radius, space } from '../theme/tokens'
import { ConfirmDialog } from './Dialog'
import { useReadOnly } from './form'
import { useSnackbar } from './feedback'
import { ListItem } from './ListItem'
import { PhotoViewer } from './PhotoViewer'
import { Touchable } from './Pressable'
import { PickerDialog } from './PickerDialog'
import { Text } from './Text'
import { fixed } from '../theme/fixed'

/** Attached photos: tap to view, ✕ to remove (after asking), + to add from
 *  the camera or the gallery. Photos stay local until the form is saved. */
export function PhotoStrip({
  photos,
  onChange,
  label = 'תמונות',
  multiple = true,
  compact = false,
}: {
  photos: string[]
  onChange: (photos: string[]) => void
  label?: string
  multiple?: boolean
  /** a grouped form: smaller thumbnails, and the empty state is one line of pills, not four big tiles */
  compact?: boolean
}) {
  const { colors } = useTheme()
  const snack = useSnackbar()
  const readOnly = useReadOnly()
  const [choosing, setChoosing] = useState(false)
  const [viewing, setViewing] = useState<number | null>(null)
  const [removing, setRemoving] = useState<number | null>(null)

  const add = async (source: PickSource) => {
    setChoosing(false)
    try {
      const picked = await pickImages(source, multiple)
      if (picked.length) onChange(multiple ? [...photos, ...picked] : picked.slice(0, 1))
    } catch (e) {
      snack(pickErrorMessage(e), { tone: 'error' })
    }
  }

  // looking at a record: its photos, if any, and no way to add or remove
  if (readOnly && photos.length === 0) return null

  return (
    <View style={styles.root}>
      <Text variant="label" tone="onSurfaceVariant">
        {label}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        // a grouped form runs the strip to the sheet's edges, so nothing looks cut
        style={compact ? styles.bleed : undefined}
        contentContainerStyle={[styles.strip, compact && styles.stripBleed]}
      >
        {photos.map((uri, i) => (
          <View key={`${i}-${uri.slice(-16)}`}>
            <Touchable onPress={() => setViewing(i)} accessibilityLabel={`תמונה ${i + 1}`} style={[styles.thumb, compact && styles.small]}>
              <Image source={uri} style={styles.image} contentFit="cover" />
            </Touchable>
            {!readOnly && (
              <Touchable
                borderless
                onPress={() => setRemoving(i)}
                accessibilityLabel={`הסרת תמונה ${i + 1}`}
                hitSlop={8}
                style={styles.remove}
              >
                <X size={12} color={fixed.white} strokeWidth={3} />
              </Touchable>
            )}
          </View>
        ))}
        {photos.length === 0 && compact ? (
          // nothing attached yet: every way in is in sight, in one short line
          SOURCES.map((x) => (
            <Touchable
              key={x.source}
              onPress={() => void add(x.source)}
              accessibilityRole="button"
              accessibilityLabel={`${label}: ${x.label}`}
              style={[
                styles.pill,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.outline,
                },
              ]}
            >
              <x.icon size={18} color={colors.onSurfaceVariant} strokeWidth={1.9} />
              <Text variant="label" tone="onSurface">
                {x.label}
              </Text>
            </Touchable>
          ))
        ) : photos.length === 0 ? (
          // nothing attached yet: every way in is in sight, PDF included
          SOURCES.map((x) => (
            <Touchable
              key={x.source}
              feedback="scale"
              onPress={() => void add(x.source)}
              accessibilityRole="button"
              accessibilityLabel={`${label}: ${x.label}`}
              style={[
                styles.thumb,
                styles.add,
                {
                  backgroundColor: colors.surfaceContainer,
                  borderColor: colors.outline,
                },
              ]}
            >
              <x.icon size={22} color={colors.onSurfaceVariant} strokeWidth={1.8} />
              <Text variant="caption" tone="onSurfaceVariant">
                {x.label}
              </Text>
            </Touchable>
          ))
        ) : multiple && !readOnly ? (
          <Touchable
            feedback="scale"
            onPress={() => setChoosing(true)}
            accessibilityRole="button"
            accessibilityLabel={`הוספת ${label}`}
            style={[
              styles.thumb,
              compact && styles.small,
              styles.add,
              {
                backgroundColor: colors.surfaceContainer,
                borderColor: colors.outline,
              },
            ]}
          >
            <ImagePlus size={24} color={colors.onSurfaceVariant} strokeWidth={1.8} />
          </Touchable>
        ) : null}
      </ScrollView>

      <PickerDialog visible={choosing} onClose={() => setChoosing(false)} title={`הוספת ${label}`}>
        <View>
          <ListItem
            icon={ScanLine}
            title="סריקת מסמך"
            subtitle="חיתוך ויישור אוטומטיים — לקבלות ופוליסות"
            onPress={() => void add('scan')}
          />
          <ListItem icon={Camera} title="צילום במצלמה" onPress={() => void add('camera')} />
          <ListItem
            icon={FileType2}
            title="קובץ PDF"
            subtitle={multiple ? 'כל עמוד נשמר כתמונה דחוסה' : 'העמוד הראשון נשמר כתמונה'}
            onPress={() => void add('pdf')}
          />
          <ListItem
            icon={Images}
            title="בחירה מהגלריה"
            subtitle={multiple ? 'אפשר לבחור כמה ביחד' : undefined}
            onPress={() => void add('library')}
          />
        </View>
      </PickerDialog>

      {viewing !== null && <PhotoViewer photos={photos} index={viewing} title={label} onClose={() => setViewing(null)} />}

      <ConfirmDialog
        visible={removing !== null}
        title="להסיר את התמונה?"
        message="התמונה תוסר מהרשומה כשתשמרו. אפשר לצרף אותה מחדש בכל עת."
        confirmLabel="הסרה"
        destructive
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          onChange(photos.filter((_, j) => j !== removing))
          setRemoving(null)
        }}
      />
    </View>
  )
}

const SOURCES: { source: PickSource; label: string; icon: typeof Camera }[] = [
  { source: 'scan', label: 'סריקה', icon: ScanLine },
  { source: 'camera', label: 'צילום', icon: Camera },
  { source: 'pdf', label: 'PDF', icon: FileType2 },
  { source: 'library', label: 'גלריה', icon: Images },
]

const styles = StyleSheet.create({
  root: { gap: space.sm },
  strip: { gap: space.sm, paddingTop: 6 },
  bleed: { marginHorizontal: -space.xl },
  stripBleed: { paddingHorizontal: space.xl },
  thumb: { width: 80, height: 80, borderRadius: radius.md, overflow: 'hidden' },
  small: { width: 64, height: 64 },
  pill: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.md,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  image: { width: '100%', height: '100%' },
  add: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  remove: {
    position: 'absolute',
    top: 4,
    end: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: fixed.overPhoto,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
