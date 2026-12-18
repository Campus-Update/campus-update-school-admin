import { useEffect, useState } from 'react'
import LoginPage from './components/school/LoginPage.jsx'
import ResetPasswordPage from './components/school/ResetPasswordPage.jsx'
import OverviewPage from './components/school/OverviewPage.jsx'
import ModulePage from './components/school/ModulePage.jsx'
import { DataProvider } from './campus-update/context/DataContext.jsx'
import { clearAuth, getAuth } from './lib/api.js'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import NewsPage from './campus-update/pages/News.jsx'
import EventsPage from './campus-update/pages/Events.jsx'
import CalendarPage from './campus-update/pages/Calendar.jsx'
import UsersPage from './campus-update/pages/Users.jsx'
import StatisticsPage from './campus-update/pages/Statistics.jsx'
import SettingsPage from './campus-update/pages/Settings.jsx'
import NotificationsPage from './campus-update/pages/Notifications.jsx'

const PAGES = ['news', 'events', 'calendar', 'users', 'stats', 'settings', 'notifications']

const PAGE_COMPONENTS = {
  news: NewsPage,
  events: EventsPage,
  calendar: CalendarPage,
  users: UsersPage,
  stats: StatisticsPage,
  settings: SettingsPage,
  notifications: NotificationsPage,
}

const TITLES = {
  news: ['News Announcements', 'Publish official announcements, research updates, and campus stories.'],
  events: ['Events', 'Schedule and manage academic events.'],
  calendar: ['Academic calendar', 'Only your institution can edit these dates.'],
  users: ['User Management', 'Manage students, staff and admin accounts.'],
  stats: ['Statistics', 'Institution performance and reach.'],
  settings: ['Settings', 'Institution and account configuration.'],
  notifications: ['Notifications', 'Updates and activity for your institution.'],
}

const fromHash = () => {
  const h = window.location.hash.replace(/^#\/?/, '')
  return PAGES.includes(h) ? h : 'overview'
}

function SchoolAdminApp({ onLogout }) {
  const [route, setRoute] = useState(fromHash)

  useEffect(() => {
    const onHash = () => setRoute(fromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const navigate = (id) => {
    if (PAGES.includes(id) || id === 'overview') window.location.hash = `/${id}`
  }

  // A crash in any page used to unmount React and leave a blank screen.
  return (
    <ErrorBoundary routeKey={route}>
      {route === 'overview'
        ? <OverviewPage onNavigate={navigate} onLogout={onLogout} />
        : (() => {
            const [title, subtitle] = TITLES[route]
            const Page = PAGE_COMPONENTS[route]
            return (
              <ModulePage active={route} title={title} subtitle={subtitle} onNavigate={navigate} onLogout={onLogout}>
                <Page />
              </ModulePage>
            )
          })()}
    </ErrorBoundary>
  )
}

export default function App() {
  // Invite links land on a real path (/reset-password?email=...&code=...), not a hash route.
  if (/^\/reset-password\/?$/i.test(window.location.pathname)) return <ResetPasswordPage />
  const [authed, setAuthed] = useState(() => !!getAuth())
  if (!authed) return <LoginPage onLoggedIn={() => setAuthed(true)} />
  const logout = () => {
    clearAuth()
    setAuthed(false)
  }
  return (
    <DataProvider>
      <SchoolAdminApp onLogout={logout} />
    </DataProvider>
  )
}
