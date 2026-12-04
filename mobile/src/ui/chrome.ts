import { createContext } from 'react'
import { makeMutable, withSpring } from 'react-native-reanimated'
import { spring } from '../theme/tokens'

/**
 * The floating chrome over the tab screens: the navigation pill and the FAB.
 *
 * The pill floats above the content, which scrolls underneath it, and folds
 * away while the user scrolls down a list and comes back on the way up.
 */
export const NAV_HEIGHT = 64
/** gap between the pill and the screen's edges */
export const NAV_MARGIN = 12

/** 0 = shown, 1 = folded away; drives both the pill and the FAB on the UI thread */
export const navHidden = makeMutable(0)

/**
 * How much room a tab screen keeps under its content for the pill (0 on
 * stack screens, which have no pill). Provided by the tabs layout.
 */
export const TabInset = createContext(0)

/** px scrolled in one direction before the pill folds or returns: a resting finger trembles */
const FOLD_STEP = 24

let lastY = 0
let travelled = 0
let hidden = false

function setHidden(next: boolean) {
  if (next === hidden) return
  hidden = next
  navHidden.value = withSpring(next ? 1 : 0, spring.glide)
}

/** Fed by every tab screen's scroll position. */
export function reportScroll(y: number) {
  const dy = y - lastY
  lastY = y
  // near the top the pill is always there
  if (y < NAV_HEIGHT) {
    travelled = 0
    setHidden(false)
    return
  }
  // distance builds up in one direction; a change of direction starts over
  travelled = Math.sign(dy) === Math.sign(travelled) ? travelled + dy : dy
  if (travelled > FOLD_STEP) setHidden(true)
  else if (travelled < -FOLD_STEP) setHidden(false)
}

/** A new screen starts with the pill shown. */
export function resetChrome() {
  lastY = 0
  travelled = 0
  setHidden(false)
}
