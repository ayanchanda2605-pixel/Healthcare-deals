import { NavLink, Outlet, Link } from 'react-router-dom'
import { Activity } from 'lucide-react'

const NAV = [
  ['/', 'Overview'], ['/transactions', 'Transactions'], ['/companies', 'Companies'],
  ['/investors', 'Investors'], ['/analytics', 'Analytics'], ['/reports', 'Reports'], ['/methodology', 'Methodology'],
]

export default function Layout() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-navy-900 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link to="/" className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-accent" />
            <span className="text-sm font-semibold tracking-wide">INDIA HEALTHCARE DEAL INTELLIGENCE</span>
          </Link>
          <nav className="flex flex-wrap gap-1 text-sm">
            {NAV.map(([to, label]) => (
              <NavLink key={to} to={to} end={to === '/'}
                className={({ isActive }) => `rounded px-3 py-1.5 transition-colors ${isActive ? 'bg-navy-700 text-accent' : 'text-slate-300 hover:bg-navy-800 hover:text-white'}`}>
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8"><Outlet /></main>
      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">
        Tracking Transactions. Understanding Healthcare Deal Flow. · Data is compiled from public sources and may be incomplete. Not investment advice.
      </footer>
    </div>
  )
}
