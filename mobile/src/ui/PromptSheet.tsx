import { useState } from 'react'
import { Button } from './Button'
import { Sheet } from './Sheet'
import { TextField } from './TextField'

/**
 * Asks for one short name (a new category, a new name for one) in a small
 * sheet: the field has the keyboard at once, and the button says what will
 * happen. `validate` returns why the name can't be used, or null. Closing
 * with a changed name asks first, like any form.
 */
export function PromptSheet({
  title,
  label,
  initial = '',
  confirmLabel,
  validate,
  onConfirm,
  onClose,
  maxLength = 24,
}: {
  title: string
  label: string
  initial?: string
  /** given the trimmed name, e.g. (n) => `הוספת ${n}` */
  confirmLabel: (name: string) => string
  validate?: (name: string) => string | null
  onConfirm: (name: string) => void
  onClose: () => void
  maxLength?: number
}) {
  const [visible, setVisible] = useState(true)
  const [value, setValue] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const name = value.trim().replace(/\s+/g, ' ')
  const close = () => setVisible(false)

  const confirm = () => {
    if (!name) return setError('צריך שם')
    if (name === initial.trim()) return close()
    const problem = validate?.(name) ?? null
    if (problem) return setError(problem)
    onConfirm(name)
    close()
  }

  return (
    <Sheet visible={visible} onClose={close} onDismissed={onClose} title={title} dirty={name !== initial.trim() && name !== ''}>
      <TextField
        label={label}
        value={value}
        onChangeText={(t) => {
          setValue(t)
          setError(null)
        }}
        error={error}
        autoFocus
        maxLength={maxLength}
        returnKeyType="done"
        onSubmitEditing={confirm}
      />
      <Button label={name ? confirmLabel(name) : 'שמירה'} size="large" onPress={confirm} />
    </Sheet>
  )
}
