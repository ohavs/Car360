import * as Haptics from 'expo-haptics'

/**
 * One scale of touch feedback, and one rule for when (same as noted and
 * HEB-CALENDAR). A buzz only when something actually changed, so it means
 * something:
 *
 *   choosing, navigating, opening a sheet      → nothing
 *   a state flips: switch, chip, tile, car     → light
 *   something is written or deleted            → medium
 *   it failed                                  → error
 *
 * `tick` is only for the detents of a wheel or a date grid under a moving
 * finger, where silence would feel like the wheel is slipping.
 */
export const haptic = {
  tick: () => void Haptics.selectionAsync().catch(() => {}),
  light: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}),
  medium: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}),
  error: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}),
}
