/**
 * Whether a form's draft differs from what it opened with.
 *
 * Shallow, one level into arrays and plain objects - which is all a record
 * is. It replaced `JSON.stringify` of both sides on every keystroke, which
 * with photos kept inline in a record meant serialising megabytes per letter.
 */
export function isDirty(a: object, b: object): boolean {
  const x = a as Record<string, unknown>
  const y = b as Record<string, unknown>
  const keys = new Set([...Object.keys(x), ...Object.keys(y)])
  for (const k of keys) if (!same(x[k], y[k])) return true
  return false
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  // a field cleared back to nothing is not a change
  if ((a === undefined || a === '') && (b === undefined || b === '')) return true
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => same(v, b[i]))
  if (a && b && typeof a === 'object' && typeof b === 'object') return !isDirty(a, b)
  return false
}
