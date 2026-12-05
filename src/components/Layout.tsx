import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { LiveContext, SECTORS, timeAgo, useLivePoll } from '../services/api'
import { useScrollY } from './motion'

const NAV: [string, string][] = [['/transactions', 'Deals'], ['/companies', 'Companies'], ['/investors', 'Investors'], ['/analytics', 'Analytics'], ['/methodology', 'Method']]

export default function Layout() {
  const live = useLivePoll()
  const s = live.status
  const { pathname } = useLocation()
  const y = useScrollY()
  const home = pathname === '/'
  const [menu, setMenu] = useState(false)
  const [sectors, setSectors] = useState(false)
  const overHero = (home && y < 48) || (menu && home)          // transparent over the navy hero, solid once you scroll
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => { setMenu(false); setSectors(false); window.scrollTo(0, 0) }, [pathname])
  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setSectors(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setSectors(false); setMenu(false) } }
    document.addEventListener('mousedown', onDoc); document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey) }
  }, [])

  const link = (active: boolean) => `relative px-3 py-2 text-sm transition-colors ${overHero
    ? (active ? 'text-white' : 'text-onnavy hover:text-white')
    : (active ? 'text-midnight font-medium' : 'text-muted hover:text-midnight')}`

  return (
    <LiveContext.Provider value={live}>
      <div className="flex min-h-screen flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[60] focus:rounded focus:bg-white focus:px-3 focus:py-2">Skip to content</a>
        <header className={`fixed inset-x-0 top-0 z-50 transition-[background-color,border-color,backdrop-filter] duration-300 ${menu ? 'border-b border-white/10 bg-midnight' : overHero ? 'border-b border-transparent bg-transparent' : 'border-b border-rule bg-white/95 backdrop-blur-sm'}`}>
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 md:px-6">
            <Link to="/" className={`display text-[15px] font-semibold tracking-tight transition-colors ${overHero ? 'text-white' : 'text-midnight'}`} aria-label="India Healthcare Deal Intelligence, home">
              India Healthcare <span className={overHero ? 'text-teal-glow' : 'text-teal'}>Deal Intelligence</span>
            </Link>
            <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
              <NavLink to="/transactions" className={({ isActive }) => link(isActive)}>Deals</NavLink>
              <div ref={box} className="relative" onMouseLeave={() => setSectors(false)}>
                <button className={link(false) + ' inline-flex items-center gap-1'} aria-expanded={sectors} aria-haspopup="true"
                  onClick={() => setSectors(!sectors)} onMouseEnter={() => setSectors(true)}>
                  Sectors <svg width="10" height="10" viewBox="0 0 10 10" className={`transition-transform ${sectors ? 'rotate-180' : ''}`} aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
                </button>
                <div className={`menu absolute left-0 top-full w-72 pt-2 ${sectors ? 'open' : ''}`}>
                  <ul className="rounded-sm border border-rule bg-white py-1 shadow-[0_12px_32px_-12px_rgba(10,23,48,.35)]">
                    {SECTORS.map(x => (
                      <li key={x}><Link to={`/transactions?sector=${encodeURIComponent(x)}`} tabIndex={sectors ? 0 : -1} className="block px-4 py-2 text-sm text-ink transition-colors hover:bg-teal-soft hover:text-teal-deep">{x}</Link></li>
                    ))}
                  </ul>
                </div>
              </div>
              {NAV.slice(1).map(([to, label]) => <NavLink key={to} to={to} className={({ isActive }) => link(isActive)}>{label}</NavLink>)}
            </nav>
            <div className="flex items-center gap-3">
              <div className={`hidden items-center gap-2 text-xs lg:flex ${overHero ? 'text-onnavy' : 'text-muted'}`} aria-live="polite">
                <span className={`live-dot inline-block h-1.5 w-1.5 rounded-full ${s ? 'bg-teal-glow' : 'bg-slate-400'}`} />
                {s ? `Pipeline ran ${timeAgo(s.lastSuccessfulRun)}` : 'Connecting…'}
              </div>
              <button className={`inline-flex h-9 w-9 items-center justify-center rounded-sm md:hidden ${overHero ? 'text-white' : 'text-midnight'}`}
                aria-label={menu ? 'Close menu' : 'Open menu'} aria-expanded={menu} onClick={() => setMenu(!menu)}>
                <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                  {menu ? <path d="M4 4 16 16M16 4 4 16" stroke="currentColor" strokeWidth="1.6" /> : <path d="M3 6h14M3 10h14M3 14h14" stroke="currentColor" strokeWidth="1.6" />}
                </svg>
              </button>
            </div>
          </div>
          <div className={`grid overflow-hidden bg-midnight transition-[grid-template-rows] duration-300 md:hidden ${menu ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
            <nav className="min-h-0" aria-label="Mobile">
              <ul className="space-y-0.5 px-4 pb-5 pt-2">
                {[['/', 'Overview'], ...NAV].map(([to, label]) => (
                  <li key={to}><NavLink to={to} end={to === '/'} tabIndex={menu ? 0 : -1} className={({ isActive }) => `block rounded-sm px-3 py-2.5 text-[15px] ${isActive ? 'bg-midnight-2 text-white' : 'text-onnavy'}`}>{label}</NavLink></li>
                ))}
                <li className="px-3 pb-1 pt-3 text-xs text-onnavy/70">Sectors</li>
                {SECTORS.map(x => <li key={x}><Link to={`/transactions?sector=${encodeURIComponent(x)}`} tabIndex={menu ? 0 : -1} className="block rounded-sm px-3 py-2 text-sm text-onnavy">{x}</Link></li>)}
              </ul>
            </nav>
          </div>
        </header>
        <main id="main" key={pathname} className={`page-in flex-1 ${home ? '' : 'mx-auto w-full max-w-7xl px-4 pb-16 pt-24 md:px-6'}`}><Outlet /></main>
        <footer className="bg-midnight text-onnavy">
          <div className="mx-auto max-w-7xl px-4 py-8 text-xs leading-relaxed md:px-6">
            <p className="display text-sm font-semibold text-white">India Healthcare Deal Intelligence</p>
            <p className="mt-2 max-w-3xl">Compiled from public sources by software, with each record labelled by how well it is sourced. It can be incomplete or wrong. Not investment advice. Check the original source before relying on a figure.</p>
            <p className="mt-1 text-onnavy/70">This page checks for new deals every minute while open.</p>
          </div>
        </footer>
      </div>
    </LiveContext.Provider>
  )
}
