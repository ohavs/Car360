import { CalendarDays, Check, Hash, Link2, Phone, Plus, StickyNote, Trash2, type LucideIcon } from 'lucide-react-native'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { BlockType, InfoBlock } from '@shared/types'
import { formatDate, newId } from '@shared/utils'
import { space } from '../../theme/tokens'
import { Button, ConfirmDialog, DateField, FieldGroup, GroupBlock, InputRow, PressRow, SwitchRow, Text, TileStrip, useReadOnly, type Tile } from '../../ui'

export const BLOCK_ICON: Record<BlockType, LucideIcon> = {
  text: StickyNote,
  number: Hash,
  date: CalendarDays,
  phone: Phone,
  link: Link2,
}

const TYPES: Tile<BlockType>[] = [
  { value: 'text', label: 'טקסט' },
  { value: 'number', label: 'מספר' },
  { value: 'date', label: 'תאריך' },
  { value: 'phone', label: 'טלפון' },
  { value: 'link', label: 'קישור' },
]

/**
 * "יד חופשית": the user's own named fields — anything the fixed form lacks.
 * One box: each field a row; tapping one unfolds it in place (never a second
 * sheet over the editor). Edits go straight into the form's draft and are
 * saved with it.
 */
export function BlocksEditor({
  blocks,
  onChange,
  title = 'פרטים נוספים',
}: {
  blocks: InfoBlock[]
  onChange: (blocks: InfoBlock[]) => void
  title?: string
}) {
  const readOnly = useReadOnly()
  const [open, setOpen] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<InfoBlock | null>(null)

  const update = (b: InfoBlock) => onChange(blocks.map((x) => (x.id === b.id ? b : x)))
  const remove = (id: string) => {
    onChange(blocks.filter((b) => b.id !== id))
    if (open === id) setOpen(null)
  }
  const fold = (b: InfoBlock) => {
    // an untouched new field just goes away
    if (!b.title.trim() && !b.value.trim()) return remove(b.id)
    if (!b.title.trim()) return setError('תנו לשדה שם')
    update({ ...b, title: b.title.trim(), value: b.value.trim(), remind: b.type === 'date' ? b.remind : undefined })
    setError(null)
    setOpen(null)
  }
  const openOne = (id: string) => {
    const current = blocks.find((b) => b.id === open)
    if (current && !current.title.trim() && !current.value.trim()) remove(current.id)
    setError(null)
    setOpen(id)
  }
  const add = () => {
    const b: InfoBlock = { id: newId(), title: '', type: 'text', value: '' }
    onChange([...blocks.filter((x) => x.id !== open || x.title.trim() || x.value.trim()), b])
    setError(null)
    setOpen(b.id)
  }

  if (readOnly && blocks.length === 0) return null

  return (
    <>
      <FieldGroup title={title}>
        {blocks.map((b) =>
          b.id === open ? (
            <BlockEditor
              key={b.id}
              block={b}
              error={error}
              onChange={(next) => {
                update(next)
                if (next.title.trim()) setError(null)
              }}
              onDone={() => fold(b)}
              onDelete={() => (b.title.trim() || b.value.trim() ? setConfirming(b) : remove(b.id))}
            />
          ) : (
            <PressRow
              key={b.id}
              icon={BLOCK_ICON[b.type]}
              label={b.title || 'ללא שם'}
              value={(b.type === 'date' ? formatDate(b.value) : b.value) || undefined}
              placeholder="—"
              onPress={() => openOne(b.id)}
            />
          ),
        )}
        {!readOnly && <PressRow icon={Plus} label="הוספת שדה משלכם" placeholder="קוד רדיו, מוסך קבוע…" onPress={add} />}
      </FieldGroup>
      <ConfirmDialog
        visible={Boolean(confirming)}
        title="למחוק את השדה?"
        message={`"${confirming?.title || 'ללא שם'}" יימחק מהטופס. השינוי יישמר כשתשמרו את הטופס.`}
        confirmLabel="מחיקה"
        destructive
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          if (confirming) remove(confirming.id)
          setConfirming(null)
        }}
      />
    </>
  )
}

function BlockEditor({
  block,
  error,
  onChange,
  onDone,
  onDelete,
}: {
  block: InfoBlock
  error: string | null
  onChange: (b: InfoBlock) => void
  onDone: () => void
  onDelete: () => void
}) {
  const set = (patch: Partial<InfoBlock>) => onChange({ ...block, ...patch })
  return (
    <View>
      <InputRow label="שם השדה" value={block.title} onChangeText={(title) => set({ title })} placeholder="למשל: קוד רדיו" />
      {error ? (
        <GroupBlock>
          <Text variant="caption" tone="danger">
            {error}
          </Text>
        </GroupBlock>
      ) : null}
      <GroupBlock>
        <TileStrip tiles={TYPES} selected={block.type} onSelect={(type) => type !== block.type && set({ type, value: '' })} bleed={false} />
      </GroupBlock>
      {block.type === 'date' ? (
        <>
          <DateField variant="row" label="תאריך" placeholder="בחירה" value={block.value} onChange={(value) => set({ value })} />
          <SwitchRow label="להזכיר לפני התאריך" value={Boolean(block.remind)} onValueChange={(remind) => set({ remind })} />
        </>
      ) : (
        <InputRow
          label="ערך"
          value={block.value}
          onChangeText={(value) => set({ value })}
          keyboardType={block.type === 'number' ? 'decimal-pad' : block.type === 'phone' ? 'phone-pad' : block.type === 'link' ? 'url' : 'default'}
          autoCapitalize="none"
          ltr={block.type === 'phone' || block.type === 'link' || block.type === 'number'}
          multiline={block.type === 'text'}
        />
      )}
      <View style={styles.actions}>
        <Button label="מחיקה" icon={Trash2} variant="dangerText" onPress={onDelete} />
        <Button label="סיום" icon={Check} variant="tonal" onPress={onDone} style={styles.flex} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.sm, alignItems: 'center', paddingHorizontal: space.md, paddingBottom: space.md },
  flex: { flex: 1 },
})
