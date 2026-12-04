import { Tabs, type BottomTabBarProps } from 'expo-router/tabs'
import { Bell, FileSearch, FileText, House, Settings } from 'lucide-react-native'
import { useReminders } from '../../data/RemindersProvider'
import { useRegistrySync } from '../../data/registrySync'
import { useUpdates } from '../../features/updates/UpdateProvider'
import { NavigationBar, type NavItem } from '../../ui'
import { NAV_HEIGHT, NAV_MARGIN, resetChrome, TabInset } from '../../ui/chrome'

function TabBar({ state, navigation }: BottomTabBarProps) {
  const { reminders } = useReminders()
  const { hasUpdate } = useUpdates()
  // what needs attention now: overdue or due within a week
  const urgent = reminders.filter((r) => r.daysLeft <= 7).length

  const items: NavItem[] = [
    { key: 'index', label: 'בית', icon: House },
    { key: 'reminders', label: 'תזכורות', icon: Bell, badge: urgent },
    { key: 'report', label: 'דוח רכב', icon: FileSearch },
    { key: 'documents', label: 'מסמכים', icon: FileText },
    { key: 'settings', label: 'הגדרות', icon: Settings, badge: hasUpdate },
  ]
  const active = state.routes[state.index]?.name ?? 'index'

  return (
    <NavigationBar
      items={items}
      activeKey={active}
      onSelect={(key) => {
        const route = state.routes.find((r) => r.name === key)
        if (!route) return
        const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
        if (!event.defaultPrevented) navigation.navigate(route.name)
      }}
    />
  )
}

export default function TabsLayout() {
  // test dates follow the Ministry of Transport without a manual fetch
  useRegistrySync()
  return (
    // tab screens keep room under their content for the floating pill
    <TabInset.Provider value={NAV_HEIGHT + NAV_MARGIN}>
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      // back from any tab returns home; back on home leaves the app
      backBehavior="firstRoute"
      // no sideways slide between tabs: tabs are places, not a timeline. The
      // navigator's own fade runs on the native driver and could leave a
      // detached tab at opacity 0 (a blank screen); each tab fades itself in
      // (see Screen) instead
      screenOptions={{ headerShown: false, animation: 'none' }}
      // arriving at a tab (or back at it from a pushed screen) shows the pill
      screenListeners={{ focus: resetChrome }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="reminders" />
      <Tabs.Screen name="report" />
      <Tabs.Screen name="documents" />
      <Tabs.Screen name="settings" />
    </Tabs>
    </TabInset.Provider>
  )
}
