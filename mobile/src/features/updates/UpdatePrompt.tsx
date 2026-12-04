import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { haptic } from '../../lib/haptics'
import { readPref, writePref } from '../../lib/storage'
import { space } from '../../theme/tokens'
import { Button, Sheet } from '../../ui'
import { UpdatePanel } from './UpdatePanel'
import { useUpdates } from './UpdateProvider'

const DISMISSED = 'updatePromptDismissed'

/**
 * Pops up over whatever is on screen when a newer build is found, once per
 * version: "later" remembers that build and waits for the next one. The
 * panel inside runs the whole download → install flow, so the sheet stays up
 * through it instead of sending the user to Settings.
 */
export function UpdatePrompt() {
  const { phase } = useUpdates()
  // the newest build the user already said "later" to
  const [dismissed, setDismissed] = useState(() => readPref<number>(DISMISSED, 0))
  const code = 'release' in phase && phase.release ? phase.release.versionCode : null
  const open = code !== null && code > dismissed

  useEffect(() => {
    if (open) haptic.toggle()
  }, [open])

  const later = () => {
    if (code === null) return
    writePref(DISMISSED, code)
    setDismissed(code)
  }

  const busy = phase.kind === 'downloading' || phase.kind === 'installing' || phase.kind === 'confirming'

  return (
    <Sheet
      visible={open}
      onClose={later}
      title="גרסה חדשה מוכנה"
      footer={
        !busy ? (
          <View style={styles.footer}>
            <Button label="אחר כך" variant="text" onPress={later} />
          </View>
        ) : undefined
      }
    >
      <UpdatePanel />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  footer: { alignItems: 'center', paddingTop: space.xs },
})
