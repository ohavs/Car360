import { isLight } from './palettes'

/**
 * The colours that do not follow the palette, on purpose, each named for
 * what it is: a photo is shown on black whatever the theme, an Israeli plate
 * is yellow, Google's logo is Google's. Everything else comes from the
 * palette (ESLint forbids a colour literal anywhere outside src/theme).
 */
export const fixed = {
  white: '#ffffff',
  black: '#000000',
  /** a control floating over a photo (✕ on a thumbnail, the viewer's bars) */
  overPhoto: 'rgba(0,0,0,0.6)',
  overPhotoBar: 'rgba(0,0,0,0.35)',
  overPhotoButton: 'rgba(255,255,255,0.15)',
  /** the ripple on a filled (dark) button */
  rippleOnFill: 'rgba(255,255,255,0.22)',
  ripple: { light: 'rgba(15,23,42,0.10)', dark: 'rgba(255,255,255,0.14)' },
  shadow: '#000000',
  plate: { yellow: '#fcd34d', edge: 'rgba(0,0,0,0.12)', text: '#000000' },
  /** the Android notification light and icon tint */
  alert: '#dc2626',
  google: { red: '#EA4335', blue: '#4285F4', yellow: '#FBBC05', green: '#34A853' },
} as const

/** The ripple for a filled control, from the colour of its content: light
 *  content sits on a dark fill (a white ripple shows), dark content on a light
 *  one, as the filled buttons are in the dark theme. */
export function rippleOn(content: string): string {
  return isLight(content) ? fixed.rippleOnFill : fixed.ripple.light
}
