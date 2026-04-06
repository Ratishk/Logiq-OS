import { NavLink } from 'react-router-dom'
import { format } from 'date-fns'

const NAV = [
  { to: '/', label: 'Portfolio' },
  { to: '/reports', label: 'LP reports' },
  { to: '/crm', label: 'Investor CRM' },
  { to: '/deals', label: 'Deal flow' },
  { to: '/vault', label: 'Research vault' },
  { to: '/alt-data', label: 'Alt data' },
  { to: '/calendar', label: 'Calendar & tasks' },
]

export function Sidebar({ onOpenSettings }) {
  const today = format(new Date(), 'MMM d, yyyy')

  return (
    <aside className="fixed left-0 top-0 z-40 flex h-screen w-[240px] flex-col border-r border-logiq-border bg-[#0d1a30]">
      <div className="border-b border-logiq-border px-5 py-6">
        <div className="font-bold tracking-tight text-logiq-text">
          <span className="text-xl">Logiq</span>
        </div>
        <p className="mt-1 text-[10px] font-medium uppercase tracking-widest text-logiq-text-secondary">
          Operating system
        </p>
      </div>
      <nav className="flex flex-1 flex-col gap-0.5 p-3">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `rounded-md px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'border-l-2 border-logiq-accent bg-logiq-card/80 pl-[10px] text-logiq-text'
                  : 'border-l-2 border-transparent pl-[10px] text-logiq-text-secondary hover:bg-logiq-card/40 hover:text-logiq-text'
              }`
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-logiq-border p-4">
        <p className="text-xs text-logiq-text-secondary">{today}</p>
        <button
          type="button"
          onClick={onOpenSettings}
          className="mt-2 flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm text-logiq-text-secondary hover:bg-logiq-card hover:text-logiq-text"
        >
          Settings
        </button>
        <div className="mt-3">
          <p className="text-xs font-medium text-logiq-text">David & Nayyir</p>
          <p className="text-[11px] text-logiq-text-secondary">Logiq Capital Partners</p>
        </div>
      </div>
    </aside>
  )
}
