import { Stack } from 'expo-router/stack'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { useEffect } from 'react'
import { InteractionManager } from 'react-native'
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { AuthProvider, useAuth } from '../features/auth/AuthProvider'
import { OfflineNotice } from '../features/sync/OfflineNotice'
import { useUploadQueue } from '../features/sync/useUploadQueue'
import { OfflineCopyGate } from '../features/storage/OfflineCopyGate'
import { NotificationsProvider } from '../features/notifications/NotificationsProvider'
import { UpdateProvider } from '../features/updates/UpdateProvider'
import { UpdatePrompt } from '../features/updates/UpdatePrompt'
import { ThemeProvider, useTheme } from '../theme/ThemeProvider'
import { CarsProvider, useGarage } from '../data/CarsProvider'
import { migratePhotos } from '../data/migratePhotos'
import { RemindersProvider } from '../data/RemindersProvider'
import { SnackbarProvider } from '../ui'
import { installCrashLog } from '../lib/crashLog'

// a render error shows a way back instead of closing the app
export { CrashScreen as ErrorBoundary } from '../features/crash/CrashScreen'

installCrashLog()

// keep the native splash up until we know whether someone is signed in, so
// the first thing on screen is the right screen rather than a flash of login
void SplashScreen.preventAutoHideAsync()
SplashScreen.setOptions({ duration: 250, fade: true })

/** Moves photos kept inside records to Storage, once, when the app is idle. */
function usePhotoMigration(uid: string | null) {
  const { allCars, loading } = useGarage()
  const ready = Boolean(uid) && !loading && allCars.length > 0
  useEffect(() => {
    if (!ready || !uid) return
    let timer: ReturnType<typeof setTimeout> | undefined
    // after the first screen settled, never in the middle of opening one
    const task = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => void migratePhotos(uid, allCars), 4000)
    })
    return () => {
      task.cancel()
      if (timer) clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per account, with the cars known then
  }, [ready, uid])
}

const EDITOR_SHEET = {
  presentation: 'transparentModal',
  // the sheet glides in on its own; the route itself just appears
  animation: 'none',
  contentStyle: { backgroundColor: 'transparent' },
} as const

function RootNavigator() {
  const { user, loading } = useAuth()
  const { colors, dark } = useTheme()
  // photos taken offline upload themselves once the network is back
  useUploadQueue(Boolean(user))
  usePhotoMigration(user?.uid ?? null)

  useEffect(() => {
    if (!loading) void SplashScreen.hideAsync()
  }, [loading])

  // the window behind React: seen during transitions and keyboard animations
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.background)
  }, [colors.background])

  if (loading) return null

  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <OfflineNotice />
      {user && <UpdatePrompt />}
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          // right-to-left app: a new screen slides in from the left (the "end"
          // side). Timing and curve come from plugins/withScreenTransitions
          animation: 'slide_from_left',
        }}
      >
        <Stack.Protected guard={Boolean(user)}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="car/[id]/index" />
          <Stack.Screen name="car/[id]/services" />
          <Stack.Screen name="car/[id]/insurance" />
          <Stack.Screen name="car/[id]/documents" />
          <Stack.Screen name="car/[id]/glovebox" />
          <Stack.Screen name="car/[id]/activity" />
          <Stack.Screen name="car/[id]/expenses" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="garage" />
          <Stack.Screen name="search" options={{ animation: 'fade' }} />
          <Stack.Screen name="car/new" options={EDITOR_SHEET} />
          <Stack.Screen name="car/[id]/edit" options={EDITOR_SHEET} />
          {/* an editor is a sheet over the screen it was opened from */}
          <Stack.Screen name="car/[id]/service-edit" options={EDITOR_SHEET} />
          <Stack.Screen name="car/[id]/insurance-edit" options={EDITOR_SHEET} />
        </Stack.Protected>
        <Stack.Protected guard={!user}>
          <Stack.Screen name="login" options={{ animation: 'fade' }} />
        </Stack.Protected>
      </Stack>
    </>
  )
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <ThemeProvider>
            <SnackbarProvider>
              {/* nothing below may open Firestore before its copy is compacted */}
              <OfflineCopyGate>
                <AuthProvider>
                  <CarsProvider>
                    <RemindersProvider>
                      <NotificationsProvider>
                        <UpdateProvider>
                          {/* sheets are drawn where this provider is, so it sits
                              inside every app context: anything in a sheet can
                              read the user, the cars and the updates */}
                          <BottomSheetModalProvider>
                            <RootNavigator />
                          </BottomSheetModalProvider>
                        </UpdateProvider>
                      </NotificationsProvider>
                    </RemindersProvider>
                  </CarsProvider>
                </AuthProvider>
              </OfflineCopyGate>
            </SnackbarProvider>
          </ThemeProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}
