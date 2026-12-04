import { ChevronDown, type LucideIcon } from 'lucide-react-native'
import { useState, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import type { Row } from '@shared/vehicleInsights'
import { useTheme } from '../../theme/ThemeProvider'
import { badge, radius, space } from '../../theme/tokens'
import { Card, Text, Touchable } from '../../ui'

/** A report card with a title that folds it away. */
export function ReportSection({
  icon: Icon,
  title,
  subtitle,
  count,
  collapsed = false,
  children,
}: {
  icon: LucideIcon
  title: string
  subtitle?: string
  /** shown at the end of the title, e.g. how many rows are inside */
  count?: number
  collapsed?: boolean
  children: ReactNode
}) {
  const { colors } = useTheme()
  const [open, setOpen] = useState(!collapsed)
  return (
    <Card padded={false}>
      <Touchable
        feedback="ripple"
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={title}
        style={styles.head}
      >
        <View style={[styles.icon, { backgroundColor: colors.surfaceContainer }]}>
          <Icon size={18} color={colors.onSurface} strokeWidth={2} />
        </View>
        <View style={styles.flex}>
          <Text variant="bodyStrong">{title}</Text>
          {subtitle ? (
            <Text variant="caption" tone="muted" numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {count != null ? (
          <Text variant="caption" tone="muted">
            {count}
          </Text>
        ) : null}
        <ChevronDown size={18} color={colors.muted} style={open ? styles.flipped : undefined} />
      </Touchable>
      {open ? children : null}
    </Card>
  )
}

/** Label-value lines, with a hairline between them. */
export function Rows({ rows }: { rows: Row[] }) {
  const { colors } = useTheme()
  return (
    <>
      {rows.map((r, i) => (
        <View key={`${r.label}${i}`} style={[styles.row, { borderTopColor: colors.outline }]}>
          <View style={styles.label}>
            <Text variant="label" tone="muted">
              {r.label}
            </Text>
            {r.hint ? (
              <Text variant="caption" tone="muted">
                {r.hint}
              </Text>
            ) : null}
          </View>
          <Text variant="bodyStrong" selectable style={[styles.value, r.ltr && styles.ltr]}>
            {r.value}
          </Text>
        </View>
      ))}
    </>
  )
}

/** A small heading inside a section, above a group of rows. */
export function SubHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.sub, { borderTopColor: colors.outline, backgroundColor: colors.surfaceContainer }]}>
      <Text variant="overline" tone="onSurfaceVariant">
        {title}
      </Text>
      {subtitle ? (
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  icon: { width: badge.sm + 4, height: badge.sm + 4, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  flipped: { transform: [{ rotate: '180deg' }] },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  label: { flexShrink: 0, maxWidth: '50%' },
  value: { flex: 1, textAlign: 'right' },
  ltr: { writingDirection: 'ltr' },
  sub: {
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
})
