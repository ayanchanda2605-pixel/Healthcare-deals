import { NavLink, Outlet, Link } from 'react-router-dom'
import { LiveContext, timeAgo, useLivePoll } from '../services/api'

const NAV = [
  ['/', 'Overview'], ['/transactions', 'Deals'], ['/companies', 'Companies'],
  ['/investors', 'Investors'], ['/analytics', 'Analytics'], ['/methodology', 'Method'],
]

export default function Layout() {
  const live = useLivePoll()
  const s = live.status
  return (
    <LiveContext.Provider value={live}>
      <div className="flex min-h-screen flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">Skip to content</a>
        <header className="border-b border-rule bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
            <Link to="/" className="flex items-baseline gap-2">
              <span className="serif text-xl font-semibold text-ink">Healthcare Deal Ledger</span>
              <span className="hidden text-sm text-muted sm:inline">India</span>
            </Link>
            <div className="flex items-center gap-2 text-xs text-muted" aria-live="polite">
              <span className={`live-dot inline-block h-2 w-2 rounded-full ${s ? 'bg-pine' : 'bg-slate-300'}`} />
              <span className="hidden sm:inline">{s ? `Pipeline ran ${timeAgo(s.lastSuccessfulRun)}` : 'Connecting…'}</span>
              <span className="sm:hidden">{s ? timeAgo(s.lastSuccessfulRun) : '…'}</span>
            </div>
          </div>
          <nav className="mx-auto max-w-6xl overflow-x-auto px-4" aria-label="Main">
            <ul className="flex gap-1 whitespace-nowrap text-sm">
              {NAV.map(([to, label]) => (
                <li key={to}>
                  <NavLink to={to} end={to === '/'}
                    className={({ isActive }) => `block border-b-2 px-3 py-2 ${isActive ? 'border-pine font-medium text-pine-deep' : 'border-transparent text-muted hover:text-ink'}`}>
                    {label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </header>
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 md:py-10"><Outlet /></main>
        <footer className="border-t border-rule bg-white">
          <div className="mx-auto max-w-6xl px-4 py-5 text-xs text-muted">
            <p>Compiled from public sources by software, with each record labelled by how well it is sourced. Can be incomplete or wrong. Not investment advice. Check the original source before relying on a figure.</p>
            <p className="mt-1">This page checks for new deals every minute while open.</p>
          </div>
        </footer>
      </div>
    </LiveContext.Provider>
  )
}
