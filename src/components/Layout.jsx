import { Outlet, useLocation } from 'react-router-dom'
import { useCallback, useState } from 'react'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { ComplianceFooter } from './ComplianceFooter'
import SettingsPage from '../pages/Settings'

const TITLES = {
  '/': 'Portfolio',
  '/reports': 'LP Report Generator',
  '/crm': 'Investor CRM',
  '/deals': 'Deal Flow Tracker',
  '/vault': 'Research Vault',
  '/alt-data': 'Alternative Data Feed',
  '/calendar': 'Firm Calendar & Tasks',
}

export function Layout() {
  const loc = useLocation()
  const [settingsOpen, setSettingsOpen] = useState(false)

  const title = TITLES[loc.pathname] || 'Logiq OS'

  const onOpenSettings = useCallback(() => setSettingsOpen(true), [])

  return (
    <div className="flex h-screen min-h-0 overflow-hidden bg-logiq-bg">
      <Sidebar onOpenSettings={onOpenSettings} />
      <div className="ml-[240px] flex h-screen min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar title={title} />
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-6 pb-2 pt-4">
            <Outlet />
          </div>
          <ComplianceFooter />
        </main>
      </div>
      {settingsOpen && (
        <SettingsPage embedded onClose={() => setSettingsOpen(false)} />
      )}
    </div>
  )
}
