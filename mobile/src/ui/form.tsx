import { BottomSheetTextInput } from '@gorhom/bottom-sheet'
import { ChevronLeft, X, type LucideIcon } from 'lucide-react-native'
import { Children, createContext, Fragment, isValidElement, useContext, useState, type ReactNode } from 'react'
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native'
// inside a sheet only the gesture-handler ScrollView can scroll sideways:
// the sheet's own drag would take the swipe from a plain one
import { ScrollView } from 'react-native-gesture-handler'
import { useTheme } from '../theme/ThemeProvider'
import { radius, space, type } from '../theme/tokens'
import { Switch } from './choices'
import { Touchable } from './Pressable'
import { Text } from './Text'
import { InSheetContext } from './TextField'

/*
 * The grouped form (noted, HEB-CALENDAR): a form is a few boxes, not a stack
 * of separate outlined fields. Each box is one card; its rows are 56 high
 * with a hairline between them, the label at the start and the value
 * filling the rest. What shrinks is the air between fields, never a row.
 */

/**
 * A record opened to look at, not to change: inputs show their value, the
 * choices only what was chosen, and nothing opens. A pencil in the sheet's
 * header turns editing on (FormSheet).
 */
export const FormReadOnly = createContext(false)
export const useReadOnly = () => useContext(FormReadOnly)

const ROW = 56
const LABEL_WIDTH = 92

/** Inside a sheet an input must be the sheet's own, so the keyboard lifts the sheet. */
function Input(props: TextInputProps) {
  const inSheet = useContext(InSheetContext)
  return inSheet ? <BottomSheetTextInput {...props} /> : <TextInput {...props} />
}

/** One card of rows, separated by hairlines. */
export function FieldGroup({ children, title }: { children: ReactNode; title?: string }) {
  const { colors } = useTheme()
  const rows = Children.toArray(children).filter((c) => isValidElement(c))
  return (
    <View style={styles.groupWrap}>
      {title ? (
        <Text variant="label" tone="onSurfaceVariant" style={styles.groupTitle}>
          {title}
        </Text>
      ) : null}
      <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.outline }]}>
        {rows.map((row, i) => (
          <Fragment key={i}>
            {i > 0 && <View style={[styles.divider, { backgroundColor: colors.outline }]} />}
            {row}
          </Fragment>
        ))}
      </View>
    </View>
  )
}

/** The record's name: large, no box until it has focus. */
export function TitleInput({
  value,
  onChangeText,
  placeholder,
  error,
}: {
  value: string
  onChangeText: (v: string) => void
  placeholder: string
  error?: string | null
}) {
  const { colors } = useTheme()
  const readOnly = useReadOnly()
  const [focused, setFocused] = useState(false)
  return (
    <View>
      <View
        style={[
          styles.title,
          { borderColor: error ? colors.danger : focused ? colors.outline : 'transparent', backgroundColor: focused ? colors.surface : 'transparent' },
        ]}
      >
        <Input
          value={value}
          onChangeText={onChangeText}
          editable={!readOnly}
          placeholder={readOnly ? '—' : placeholder}
          placeholderTextColor={colors.muted}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          accessibilityLabel={placeholder}
          cursorColor={colors.brand}
          selectionColor={colors.brandContainer}
          underlineColorAndroid="transparent"
          maxFontSizeMultiplier={1.2}
          style={[type.headline, styles.titleInput, { color: colors.onSurface }]}
        />
      </View>
      {error ? (
        <Text variant="caption" tone="danger" style={styles.titleError}>
          {error}
        </Text>
      ) : null}
    </View>
  )
}

/** A row that types: label at the start, the value filling the rest. */
export function InputRow({
  label,
  value,
  onChangeText,
  suffix,
  multiline,
  placeholder,
  ltr,
  ...input
}: {
  label: string
  value: string
  onChangeText: (v: string) => void
  suffix?: string
  placeholder?: string
  /** numbers, phones and links read left to right, still aligned to the start */
  ltr?: boolean
} & Pick<TextInputProps, 'keyboardType' | 'inputMode' | 'multiline' | 'autoCapitalize'>) {
  const { colors } = useTheme()
  const readOnly = useReadOnly()
  return (
    // a long text (notes) is a block: the label above, the text the full width under it
    <View style={multiline ? styles.textBlock : styles.row}>
      <Text variant={multiline ? 'caption' : 'label'} tone="onSurfaceVariant" style={multiline ? undefined : styles.rowLabel}>
        {label}
      </Text>
      <Input
        value={value}
        onChangeText={onChangeText}
        editable={!readOnly}
        placeholder={readOnly ? '—' : placeholder}
        placeholderTextColor={colors.muted}
        multiline={multiline}
        accessibilityLabel={label}
        cursorColor={colors.brand}
        selectionColor={colors.brandContainer}
        underlineColorAndroid="transparent"
        maxFontSizeMultiplier={1.3}
        textAlignVertical={multiline ? 'top' : 'center'}
        style={[type.body, multiline ? styles.blockInput : styles.rowInput, ltr && styles.ltr, { color: colors.onSurface }]}
        {...input}
      />
      {suffix ? (
        <Text variant="label" tone="muted">
          {suffix}
        </Text>
      ) : null}
    </View>
  )
}

/** Group the integer part as 15,000 and keep whatever decimal part is being typed. */
function group(raw: string): string {
  const [int, dec] = raw.split('.')
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return dec === undefined ? grouped : `${grouped}.${dec}`
}

/** A number, shown large - km and ₪ are what a record is read by. */
export function NumberCell({
  label,
  value,
  onChangeValue,
  suffix,
  decimal,
  placeholder,
}: {
  label: string
  value: number | undefined
  onChangeValue: (v: number | undefined) => void
  suffix: string
  decimal?: boolean
  /** a suggestion shown faintly until typed over (e.g. the last known km) */
  placeholder?: string
}) {
  const { colors } = useTheme()
  const readOnly = useReadOnly()
  // the text as typed - "12." must survive until the next digit arrives
  const [raw, setRaw] = useState(value != null ? String(value) : '')
  const typed = raw === '' ? undefined : Number(raw)
  // changed from outside (a scanned receipt, a reset): show that instead
  const shown = typed === value ? group(raw) : value == null ? '' : group(String(value))
  return (
    <View style={styles.cell}>
      <Text variant="caption" tone="onSurfaceVariant">
        {label}
      </Text>
      <View style={styles.cellValue}>
        <Input
          value={shown}
          onChangeText={(t) => {
            let clean = t.replace(decimal ? /[^\d.]/g : /\D/g, '')
            if (decimal) {
              const [int, ...rest] = clean.split('.')
              clean = rest.length ? `${int}.${rest.join('').slice(0, 2)}` : int
            }
            setRaw(clean)
            if (clean === '' || clean === '.') return onChangeValue(undefined)
            const n = Number(clean)
            if (Number.isFinite(n)) onChangeValue(n)
          }}
          keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
          editable={!readOnly}
          placeholder={readOnly ? '—' : (placeholder ?? '—')}
          placeholderTextColor={colors.muted}
          accessibilityLabel={label}
          cursorColor={colors.brand}
          selectionColor={colors.brandContainer}
          underlineColorAndroid="transparent"
          maxFontSizeMultiplier={1.2}
          style={[type.title, styles.cellInput, { color: colors.onSurface }]}
        />
        <Text variant="label" tone="muted">
          {suffix}
        </Text>
      </View>
    </View>
  )
}

/** Two cells side by side in one row, with a hairline between them. */
export function PairRow({ children }: { children: [ReactNode, ReactNode] }) {
  const { colors } = useTheme()
  return (
    <View style={styles.pair}>
      <View style={styles.flex}>{children[0]}</View>
      <View style={[styles.pairDivider, { backgroundColor: colors.outline }]} />
      <View style={styles.flex}>{children[1]}</View>
    </View>
  )
}

/** A row that opens something (a date, a picker): label, value, and a ✕ or chevron. */
export function PressRow({
  label,
  value,
  placeholder,
  detail,
  icon: Icon,
  onPress,
  onClear,
}: {
  label: string
  value?: string
  placeholder?: string
  /** quiet text after the value, e.g. "לפני 5 חודשים" */
  detail?: string
  icon?: LucideIcon
  onPress: () => void
  onClear?: () => void
}) {
  const { colors } = useTheme()
  const readOnly = useReadOnly()
  return (
    <Touchable
      feedback="ripple"
      onPress={onPress}
      disabled={readOnly}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value ?? placeholder ?? ''}`}
      style={styles.row}
    >
      {Icon ? <Icon size={20} color={colors.onSurfaceVariant} strokeWidth={1.9} /> : null}
      <Text variant="label" tone="onSurfaceVariant" style={Icon ? undefined : styles.rowLabel}>
        {label}
      </Text>
      <View style={styles.pressValue}>
        <Text variant="bodyStrong" tone={value ? 'onSurface' : 'muted'} numberOfLines={1}>
          {value || placeholder}
        </Text>
        {detail ? (
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      {readOnly ? null : onClear && value ? (
        <Touchable borderless onPress={onClear} accessibilityRole="button" accessibilityLabel={`ניקוי ${label}`} style={styles.clear}>
          <X size={18} color={colors.muted} strokeWidth={2.2} />
        </Touchable>
      ) : (
        <ChevronLeft size={18} color={colors.muted} strokeWidth={2} />
      )}
    </Touchable>
  )
}

/**
 * A fact, read-only: label at the start, value after it. `block` puts a long
 * text (notes) under its label at the full width. With onPress (a phone, a
 * link, a date) the row opens it.
 */
export function InfoRow({
  label,
  value,
  trailing,
  onPress,
  block,
  ltr,
}: {
  label: string
  value: string
  trailing?: ReactNode
  onPress?: () => void
  block?: boolean
  ltr?: boolean
}) {
  const body = block ? (
    <>
      <Text variant="caption" tone="onSurfaceVariant">
        {label}
      </Text>
      <Text variant="body">{value}</Text>
    </>
  ) : (
    <>
      <Text variant="label" tone="onSurfaceVariant" style={styles.rowLabel}>
        {label}
      </Text>
      <Text variant="bodyStrong" numberOfLines={2} style={[styles.infoValue, ltr && styles.ltr]}>
        {value}
      </Text>
      {trailing}
    </>
  )
  const style = block ? styles.textBlock : styles.row
  return onPress ? (
    <Touchable feedback="ripple" onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} style={style}>
      {body}
    </Touchable>
  ) : (
    <View style={style}>{body}</View>
  )
}

/** A toggle as a row: the label, a quiet detail, and the switch at the end. */
export function SwitchRow({
  label,
  detail,
  value,
  onValueChange,
}: {
  label: string
  detail?: string
  value: boolean
  onValueChange: (v: boolean) => void
}) {
  const readOnly = useReadOnly()
  return (
    <Touchable feedback="ripple" disabled={readOnly} onPress={() => onValueChange(!value)} accessibilityLabel={label} style={styles.row}>
      <View style={styles.switchText}>
        <Text variant="label">{label}</Text>
        {detail ? (
          <Text variant="caption" tone="muted">
            {detail}
          </Text>
        ) : null}
      </View>
      <Switch label={label} value={value} onValueChange={onValueChange} disabled={readOnly} />
    </Touchable>
  )
}

/** Free content inside a group row (e.g. a strip of tiles under a toggle row). */
export function GroupBlock({ children }: { children: ReactNode }) {
  return <View style={styles.block}>{children}</View>
}

export interface Tile<T extends string> {
  value: T
  label: string
}

/**
 * Short choices as tiles in one line that scrolls sideways - never wrapping
 * into a second row. The chosen one is filled in the palette's deep tone.
 */
export function TileStrip<T extends string>({
  tiles,
  selected,
  onSelect,
  bleed = true,
}: {
  tiles: Tile<T>[]
  selected?: T | null
  onSelect: (value: T) => void
  /** run to the screen edges: true inside a sheet, or the screen's own padding */
  bleed?: boolean | number
}) {
  const { colors } = useTheme()
  const readOnly = useReadOnly()
  // looking, not choosing: only what was chosen
  if (readOnly) tiles = tiles.filter((t) => t.value === selected)
  if (tiles.length === 0) return null
  const inset = bleed === true ? space.xl : bleed || 0
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={inset ? { marginHorizontal: -inset } : undefined}
      contentContainerStyle={[styles.strip, inset ? { paddingHorizontal: inset } : null]}
    >
      {tiles.map((t) => {
        const on = t.value === selected
        return (
          <Touchable
            key={t.value}
            onPress={() => onSelect(t.value)}
            disabled={readOnly}
            // 40 high, 48 to the finger
            hitSlop={4}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={[
              styles.tile,
              on
                ? { backgroundColor: colors.primary, borderColor: colors.primary }
                : { backgroundColor: colors.surface, borderColor: colors.outline },
            ]}
          >
            <Text variant="label" style={{ color: on ? colors.onPrimary : colors.onSurface }}>
              {t.label}
            </Text>
          </Touchable>
        )
      })}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  groupWrap: { gap: space.sm },
  groupTitle: { paddingHorizontal: space.xs },
  group: {
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  divider: { height: StyleSheet.hairlineWidth, marginStart: space.lg },
  title: {
    borderRadius: radius.field,
    borderWidth: 1,
    paddingHorizontal: space.md,
    marginHorizontal: -space.md,
  },
  titleInput: { paddingVertical: space.sm, paddingHorizontal: 0, textAlign: 'right' },
  titleError: { paddingTop: space.xs },
  row: {
    minHeight: ROW,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
  },
  rowLabel: { width: LABEL_WIDTH },
  rowInput: { flex: 1, minHeight: ROW - 2, paddingVertical: 0, paddingHorizontal: 0, textAlign: 'right' },
  textBlock: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.xs },
  blockInput: { minHeight: 24, paddingVertical: 0, paddingHorizontal: 0, textAlign: 'right' },
  ltr: { writingDirection: 'ltr' },
  switchText: { flex: 1, gap: 2 },
  infoValue: { flex: 1, textAlign: 'right' },
  pressValue: { flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  clear: { width: 32, height: 32, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  pair: { flexDirection: 'row', alignItems: 'stretch' },
  pairDivider: { width: StyleSheet.hairlineWidth },
  cell: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xs },
  cellValue: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  cellInput: { flex: 1, minHeight: 40, paddingVertical: 0, paddingHorizontal: 0, textAlign: 'right' },
  block: { paddingHorizontal: space.lg, paddingBottom: space.md },
  strip: { gap: space.sm, paddingVertical: 2 },
  tile: {
    height: 40,
    paddingHorizontal: space.lg,
    borderRadius: radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
