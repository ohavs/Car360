import { useRouter } from 'expo-router'
import { ChevronDown, ChevronUp, FilePlus2, FileText, FolderCog, Pencil, Plus, Shield, Trash2 } from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { DEFAULT_DOCUMENT_CATEGORIES, INSURANCE_CATEGORY, type CarDocument } from '@shared/types'
import { useGarage } from '../../data/CarsProvider'
import { useLiveSub } from '../../data/live'
import { deleteRecord, saveDocCategories } from '../../data/mutations'
import { radius, space } from '../../theme/tokens'
import {
  ActionSheet,
  Button,
  ConfirmDialog,
  EmptyState,
  FAB,
  IconButton,
  ListItem,
  PhotoViewer,
  PromptSheet,
  SectionHeader,
  Sheet,
  Skeleton,
  Tabs,
  Text,
  useSnackbar,
  ViewerAction,
} from '../../ui'
import { DocumentGrid } from '../cars/DocumentGrid'
import { InsurancePolicies } from '../insurance/InsurancePolicies'
import { DocumentSheet } from './DocumentSheet'

/** the tabs that aren't categories of the car */
const ALL = '__all'
const NONE = '__none'
const RESERVED = ['הכול', 'הכל', 'ללא קטגוריה', INSURANCE_CATEGORY]

type Prompt = { kind: 'add' } | { kind: 'rename'; name: string }

/**
 * A car's documents, in tabs: everything, the insurance tab (the policies
 * themselves and their papers), then the car's own categories — which the
 * user adds, renames, reorders and deletes (a "+" at the end of the tabs, a
 * long press on one, or the folder button for all of them). The viewer has
 * edit/delete in its top bar, a long press on a document edits it.
 *
 * Used by the car's documents screen and the documents tab: the screen puts
 * `tabs` under its app bar, `actions` in it, and shows `fab`.
 */
export function useCarDocuments(id: string | undefined, initialTab?: string) {
  const snack = useSnackbar()
  const router = useRouter()
  const { carById, canEdit } = useGarage()
  const car = carById(id)
  const editable = Boolean(car) && canEdit(id)
  const { items, loading } = useLiveSub<CarDocument>(id, 'documents')
  const categories = useMemo(() => car?.docCategories ?? DEFAULT_DOCUMENT_CATEGORIES, [car?.docCategories])

  const [tab, setTab] = useState<string>(initialTab ?? ALL)
  const [viewing, setViewing] = useState<number | null>(null)
  // null: closed · 'new' · a document to edit
  const [editing, setEditing] = useState<CarDocument | 'new' | null>(null)
  const [deleting, setDeleting] = useState<CarDocument | null>(null)
  const [adding, setAdding] = useState(false)
  const [managing, setManaging] = useState(false)
  const [acting, setActing] = useState<string | null>(null)
  const [prompt, setPrompt] = useState<Prompt | null>(null)
  const [removingCategory, setRemovingCategory] = useState<string | null>(null)

  const { known, counts } = useMemo(() => {
    const k = new Set([INSURANCE_CATEGORY, ...categories])
    const c = new Map<string, number>()
    for (const d of items) {
      const key = k.has(d.category) ? d.category : NONE
      c.set(key, (c.get(key) ?? 0) + 1)
    }
    return { known: k, counts: c }
  }, [items, categories])
  const countOf = (t: string) => (t === ALL ? items.length : (counts.get(t) ?? 0))

  const tabValues = [ALL, INSURANCE_CATEGORY, ...categories, ...(countOf(NONE) > 0 ? [NONE] : [])]
  // a tab that went away (deleted here, or on another phone) falls back to all
  const current = tabValues.includes(tab) ? tab : ALL
  const isCategory = (t: string) => categories.includes(t)
  const label = (t: string) => (t === ALL ? 'הכול' : t === NONE ? 'ללא קטגוריה' : t)

  const shown = useMemo(
    () =>
      items
        .filter((d) => current === ALL || (current === NONE ? !known.has(d.category) : d.category === current))
        .sort((a, b) => b.createdAt - a.createdAt),
    [items, current, known],
  )

  /* ------------------------------ documents ------------------------------ */

  const remove = async (doc: CarDocument) => {
    setDeleting(null)
    setViewing(null)
    try {
      await deleteRecord('documents', doc)
      snack('המסמך נמחק', { tone: 'info' })
    } catch {
      snack('המחיקה נכשלה — בדקו את החיבור ונסו שוב', { tone: 'error' })
    }
  }

  /* ------------------------------ categories ----------------------------- */

  const idsIn = (category: string) => items.filter((d) => d.category === category).map((d) => d.id)

  const saveCategories = async (next: string[], move: { ids: string[]; category: string } | undefined, done: string) => {
    if (!id) return
    try {
      await saveDocCategories(id, next, move)
      snack(done, { tone: 'success' })
    } catch {
      snack('השמירה נכשלה — בדקו את החיבור ונסו שוב', { tone: 'error' })
    }
  }

  const validateName = (exceptName?: string) => (name: string) => {
    const lower = name.toLowerCase()
    if (RESERVED.some((r) => r.toLowerCase() === lower)) return `"${name}" שמור — בחרו שם אחר`
    if (categories.some((c) => c !== exceptName && c.toLowerCase() === lower)) return 'כבר יש קטגוריה בשם הזה'
    return null
  }

  const addCategory = (name: string) => {
    setTab(name)
    void saveCategories([...categories, name], undefined, `נוספה הקטגוריה "${name}"`)
  }

  const renameCategory = (from: string, to: string) => {
    if (current === from) setTab(to)
    void saveCategories(
      categories.map((c) => (c === from ? to : c)),
      { ids: idsIn(from), category: to },
      `"${from}" נקראת עכשיו "${to}"`,
    )
  }

  const moveCategory = (name: string, by: -1 | 1) => {
    const i = categories.indexOf(name)
    const j = i + by
    if (i < 0 || j < 0 || j >= categories.length) return
    const next = [...categories]
    next[i] = categories[j]
    next[j] = name
    if (!id) return
    saveDocCategories(id, next).catch(() => snack('השמירה נכשלה — בדקו את החיבור ונסו שוב', { tone: 'error' }))
  }

  const deleteCategory = (name: string) => {
    if (current === name) setTab(ALL)
    void saveCategories(
      categories.filter((c) => c !== name),
      { ids: idsIn(name), category: '' },
      `הקטגוריה "${name}" נמחקה`,
    )
  }

  const removingCount = removingCategory ? countOf(removingCategory) : 0

  /* -------------------------------- parts -------------------------------- */

  const tabs = car ? (
    <Tabs
      tabs={tabValues.map((t) => ({ value: t, label: label(t), count: countOf(t) || undefined }))}
      selected={current}
      onSelect={setTab}
      onLongPress={editable ? (t) => isCategory(t) && setActing(t) : undefined}
      onAdd={editable ? () => setPrompt({ kind: 'add' }) : undefined}
      addLabel="קטגוריה חדשה"
    />
  ) : null

  const actions = editable ? <IconButton icon={FolderCog} label="עריכת הקטגוריות" onPress={() => setManaging(true)} /> : null

  const fab = !editable ? undefined : current === INSURANCE_CATEGORY ? (
    <FAB icon={Plus} label="הוספה" onPress={() => setAdding(true)} />
  ) : (
    <FAB icon={FilePlus2} label="מסמך חדש" onPress={() => setEditing('new')} />
  )

  const grid = <DocumentGrid docs={shown} onOpen={setViewing} onLongPress={editable ? setEditing : undefined} showCategory={current === ALL || current === NONE} />

  const content = (
    <>
      {loading && items.length === 0 ? (
        <Skeleton height={180} radius={radius.card} />
      ) : current === INSURANCE_CATEGORY && id ? (
        <>
          <InsurancePolicies carId={id} />
          <SectionHeader title="מסמכי ביטוח" />
          {shown.length > 0 ? (
            grid
          ) : (
            <Text variant="caption" tone="muted" style={styles.hint}>
              צילום של הפוליסה ושל תעודת הביטוח — מה שמבקשים בתאונה או בעצירה
            </Text>
          )}
        </>
      ) : shown.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={current === ALL ? 'עוד אין מסמכים' : `אין מסמכים ב"${label(current)}"`}
          subtitle="רישיון רכב, קבלות, תמונות — צלמו פעם אחת והם תמיד בכיס"
          action={editable && current !== NONE ? <Button label="הוספת מסמך" icon={FilePlus2} onPress={() => setEditing('new')} /> : undefined}
        />
      ) : (
        grid
      )}

      {viewing !== null && (
        <PhotoViewer
          photos={shown.map((d) => d.imageUrl)}
          index={viewing}
          title={shown[viewing]?.title}
          onClose={() => setViewing(null)}
          actions={
            editable
              ? (i) => (
                  <>
                    <ViewerAction
                      icon={Pencil}
                      label="עריכה"
                      onPress={() => {
                        setViewing(null)
                        setEditing(shown[i])
                      }}
                    />
                    <ViewerAction icon={Trash2} label="מחיקה" onPress={() => setDeleting(shown[i])} />
                  </>
                )
              : undefined
          }
        />
      )}
      {editing && id && (
        <DocumentSheet
          key={editing === 'new' ? 'new' : editing.id}
          carId={id}
          doc={editing === 'new' ? undefined : editing}
          defaultCategory={current === ALL || current === NONE ? undefined : current}
          startEditing
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog
        visible={deleting !== null}
        title="למחוק את המסמך?"
        message={`"${deleting?.title ?? ''}" יימחק. אי אפשר לשחזר.`}
        confirmLabel="מחיקה"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && void remove(deleting)}
      />

      {adding && id && (
        <ActionSheet
          title="הוספה לביטוח"
          onClose={() => setAdding(false)}
          actions={[
            { icon: Shield, label: 'פוליסה חדשה', subtitle: 'חברה, תאריכים, סוכן — עם תזכורת לפני שנגמרת', onPress: () => router.push(`/car/${id}/insurance-edit`) },
            { icon: FilePlus2, label: 'מסמך ביטוח', subtitle: 'צילום של פוליסה או של תעודת ביטוח', onPress: () => setEditing('new') },
          ]}
        />
      )}

      {/* all the categories at once: rename (tap), order, delete */}
      {managing && (
        <Sheet visible onClose={() => setManaging(false)} title="קטגוריות המסמכים" subtitle="ביטוח והכול קבועות. השאר — שלכם.">
          <View>
            {categories.map((c, i) => (
              <ListItem
                key={c}
                icon={FileText}
                title={c}
                subtitle={countOf(c) === 0 ? 'ריקה' : countOf(c) === 1 ? 'מסמך אחד' : `${countOf(c)} מסמכים`}
                onPress={() => setPrompt({ kind: 'rename', name: c })}
                trailing={
                  <View style={styles.rowActions}>
                    <IconButton icon={ChevronUp} label={`הקדמת ${c}`} disabled={i === 0} onPress={() => moveCategory(c, -1)} />
                    <IconButton icon={ChevronDown} label={`העברת ${c} אחורה`} disabled={i === categories.length - 1} onPress={() => moveCategory(c, 1)} />
                    <IconButton icon={Trash2} label={`מחיקת ${c}`} onPress={() => setRemovingCategory(c)} />
                  </View>
                }
              />
            ))}
          </View>
          <Button label="קטגוריה חדשה" icon={Plus} variant="tonal" onPress={() => setPrompt({ kind: 'add' })} />
        </Sheet>
      )}
      {acting && (
        <ActionSheet
          title={acting}
          onClose={() => setActing(null)}
          actions={[
            { icon: Pencil, label: 'שינוי שם', onPress: () => setPrompt({ kind: 'rename', name: acting }) },
            ...(categories.indexOf(acting) > 0 ? [{ icon: ChevronUp, label: 'הקדמה', onPress: () => moveCategory(acting, -1) }] : []),
            ...(categories.indexOf(acting) < categories.length - 1 ? [{ icon: ChevronDown, label: 'העברה אחורה', onPress: () => moveCategory(acting, 1) }] : []),
            { icon: Trash2, label: 'מחיקת הקטגוריה', destructive: true, onPress: () => setRemovingCategory(acting) },
          ]}
        />
      )}
      {prompt && (
        <PromptSheet
          key={prompt.kind === 'rename' ? `rename:${prompt.name}` : 'add'}
          title={prompt.kind === 'add' ? 'קטגוריה חדשה' : `שינוי שם · ${prompt.name}`}
          label="שם הקטגוריה"
          initial={prompt.kind === 'rename' ? prompt.name : ''}
          confirmLabel={(n) => (prompt.kind === 'add' ? `הוספת "${n}"` : `שמירה בשם "${n}"`)}
          validate={validateName(prompt.kind === 'rename' ? prompt.name : undefined)}
          onConfirm={(n) => (prompt.kind === 'add' ? addCategory(n) : renameCategory(prompt.name, n))}
          onClose={() => setPrompt(null)}
        />
      )}
      <ConfirmDialog
        visible={removingCategory !== null}
        title={`למחוק את "${removingCategory ?? ''}"?`}
        message={
          removingCount === 0
            ? 'הקטגוריה ריקה — רק הלשונית שלה תימחק.'
            : `${removingCount === 1 ? 'המסמך שבה לא יימחק' : `${removingCount} המסמכים שבה לא יימחקו`} — הם יעברו ל"ללא קטגוריה" ויופיעו גם ב"הכול".`
        }
        confirmLabel="מחיקת הקטגוריה"
        destructive
        onCancel={() => setRemovingCategory(null)}
        onConfirm={() => {
          const c = removingCategory
          setRemovingCategory(null)
          if (c) deleteCategory(c)
        }}
      />
    </>
  )
  return { tabs, actions, fab, content }
}

const styles = StyleSheet.create({
  hint: { paddingHorizontal: space.xs, marginTop: -space.sm },
  rowActions: { flexDirection: 'row' },
})
