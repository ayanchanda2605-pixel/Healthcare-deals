import { useRef } from 'react'
import { Link } from 'react-router-dom'
import HeroNetwork from '../components/HeroNetwork'
import TxTable from '../components/TxTable'
import { ActivityArea, SimpleBar } from '../components/Charts'
import { CountUp, MaskReveal, Reveal, RowsSkeleton, Skeleton, useScrollProgress } from '../components/motion'
import { Empty, ErrorBox } from '../components/ui'
import { SECTORS, TxRow, TYPE_LABELS, formatDate, sectorColor, timeAgo, useApi, useLive } from '../services/api'

interface Group { original_currency: string | null; value_unit: string | null; value_basis: string; deals: number; total: number }
interface Analytics {
  totals: { total: number; with_value: number; pe_vc: number; investors?: number; companies?: number; last_update: string | null; earliest_date?: string | null; latest_date?: string | null }
  monthly: { month: string; deals: number }[]
  sectors: { sector: string; deals: number }[]
  types: { transaction_type: string; deals: number }[]
  disclosedValueGroups: Group[]
}
const SECTOR_NOTE: Record<string, string> = {
  'Pharmaceuticals': 'Branded and generic pharma, APIs, CDMO, CRO, distribution',
  'Hospitals and Healthcare Services': 'Hospitals, clinics, home care, elder care',
  'Diagnostics': 'Labs, pathology, imaging, diagnostic technology',
  'Medical Devices and Equipment': 'Devices, surgical and hospital equipment, implants',
  'Biotechnology and Life Sciences': 'Biotech, biologics, biosimilars, drug discovery',
  'Healthcare Technology': 'Digital health, telemedicine, healthcare SaaS, digital pharmacy',
}
const BASIS: Record<string, string> = { enterprise_value: 'enterprise value', equity_value: 'equity value', investment_amount: 'investment amount', consideration: 'consideration', undetermined: 'basis not stated' }
const cta = 'inline-flex items-center justify-center rounded-sm px-5 py-3 text-[15px] font-medium transition-colors'

export default function Home() {
  const a = useApi<Analytics>('/api/analytics')
  const latest = useApi<{ data: TxRow[] }>('/api/transactions?pageSize=10&sort=date&dir=desc')
  const inv = useApi<{ data: { entity_name: string; deals: number }[] }>('/api/investors')
  const { status, checkedAt } = useLive()
  const t = a.data?.totals
  const rows = latest.data?.data ?? []
  const baseline = useRef<number | undefined>(undefined)
  if (baseline.current === undefined && rows.length) baseline.current = Math.max(...rows.map(r => r.transaction_id))
  const top = a.data?.disclosedValueGroups?.[0]
  const sectorCount = (name: string) => a.data?.sectors.find(s => s.sector === name)?.deals ?? 0

  // Depth-of-field hero exit, driven continuously by scroll position - not a
  // one-shot entrance. The page still scrolls normally; only these CSS
  // variables change as it does.
  const p = useScrollProgress(640)
  const heroStyle = {
    ['--hs' as any]: 1 - p * 0.06,
    ['--hy' as any]: `${p * 40}px`,
    ['--ho' as any]: 1 - p * 0.55,
    ['--hb' as any]: `${p * 4}px`,
  }

  return (
    <div>
      {/* ───────── Hero ───────── */}
      <section className="relative isolate overflow-hidden bg-midnight text-white">
        <div className="hero-exit" style={heroStyle}>
          <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 pb-24 pt-32 md:px-6 lg:min-h-[92svh] lg:grid-cols-[1.35fr_0.65fr] lg:pb-28 lg:pt-36">
            <div className="relative z-10">
              <p className="hero-rise mb-6 flex items-center gap-2 text-sm text-onnavy" style={{ ['--d' as any]: '80ms' }} aria-live="polite">
                <span className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-teal-glow" />
                {checkedAt ? `Live. Pipeline ran ${timeAgo(status?.lastSuccessfulRun)}.` : 'Connecting…'}
              </p>
              <h1 className="display text-[clamp(2.5rem,5vw,4.25rem)] font-medium leading-[1.03] tracking-[-0.01em]">
                <MaskReveal startDelay={160} delayStep={130} lines={['India Healthcare', 'Deal Intelligence']} />
              </h1>
              <p className="hero-rise mt-7 max-w-xl text-lg text-onnavy md:text-xl" style={{ ['--d' as any]: '480ms' }}>
                Tracking transactions. Understanding healthcare deal flow.
              </p>
              <div className="hero-rise mt-9 flex flex-wrap gap-3" style={{ ['--d' as any]: '640ms' }}>
                <Link to="/transactions" className={`${cta} bg-white text-midnight hover:bg-teal-soft`}>Explore Transactions</Link>
                <a href="#market" className={`${cta} border border-white/30 text-white hover:border-white hover:bg-white/10`}>View Market Intelligence</a>
              </div>
            </div>
            <div className="relative -mx-4 h-[52vh] opacity-90 sm:mx-0 lg:-mr-6 lg:h-[62vh]"
              style={{ WebkitMaskImage: 'linear-gradient(to left, black 55%, transparent)', maskImage: 'linear-gradient(to left, black 55%, transparent)' }}>
              <HeroNetwork accentCount={a.data ? Math.max(2, Math.min(7, Math.round((t?.with_value ?? 4) / 2))) : 4} />
            </div>
          </div>
        </div>
        <div className="grain pointer-events-none absolute inset-0 -z-10" />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-midnight to-transparent" />
      </section>

      {/* ───────── Market intelligence ───────── */}
      <section id="market" className="scroll-mt-14 bg-midnight">
        <div className="mx-auto max-w-7xl px-4 py-20 md:px-6 md:py-28">
          <Reveal><h2 className="display max-w-2xl text-3xl font-medium leading-tight text-white md:text-5xl">The market so far, from published deals only.</h2></Reveal>
          {t?.earliest_date && (
            <Reveal delay={60}><p className="mt-3 text-sm text-onnavy">Covering deals announced {formatDate(t.earliest_date)} to {t.latest_date ? formatDate(t.latest_date) : 'present'}.</p></Reveal>
          )}
          {a.error && <div className="mt-8"><ErrorBox message={a.error} /></div>}
          <dl className="mt-12 grid gap-px overflow-hidden rounded-sm bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { k: 'Transactions tracked', v: t ? <CountUp value={t.total} /> : null, n: t ? `${t.with_value} with a disclosed value` : '', money: false },
              { k: top ? `Disclosed value, ${top.original_currency ?? ''} ${top.value_unit ?? ''}`.replace(/\s+/g, ' ').trim() : 'Disclosed value',
                v: t ? (top ? <CountUp value={top.total} /> : <span className="text-onnavy">None yet</span>) : null,
                n: top ? `${top.deals} deals, ${BASIS[top.value_basis] ?? top.value_basis}. Other currencies and bases are never added in.` : 'Undisclosed values are left out, never counted as zero.',
                money: true },
              { k: 'Active investors and buyers', v: t && t.investors !== undefined ? <CountUp value={t.investors} /> : t ? '—' : null, n: 'Named in at least one published deal', money: false },
              { k: 'Companies covered', v: t && t.companies !== undefined ? <CountUp value={t.companies} /> : t ? '—' : null, n: 'Targets and issuers in published deals', money: false },
            ].map((m, i) => (
              <Reveal key={m.k} delay={i * 90} className="bg-midnight-2 px-6 py-8">
                <dt className="text-sm text-onnavy">{m.k}</dt>
                <dd className={`num-mono mt-3 text-5xl font-medium leading-none md:text-[52px] ${m.money ? 'money-on-dark' : 'text-white'}`}>{m.v ?? <Skeleton className="h-12 w-32" />}</dd>
                <p className="mt-4 text-xs leading-relaxed text-onnavy">{m.n}</p>
              </Reveal>
            ))}
          </dl>
        </div>
      </section>

      {/* ───────── Latest transactions ───────── */}
      <section className="bg-midnight">
        <div className="mx-auto max-w-7xl px-4 py-20 md:px-6 md:py-24">
          <Reveal className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="display text-3xl font-medium leading-tight text-white md:text-5xl">Latest transactions</h2>
              <p className="mt-3 text-sm text-onnavy" aria-live="polite">New deals appear here without a reload. {checkedAt ? 'Checked just now.' : ''}</p>
            </div>
            <Link to="/transactions" className="text-sm font-medium text-teal-glow underline-offset-4 hover:underline">All transactions</Link>
          </Reveal>
          {latest.loading && !latest.data && <RowsSkeleton rows={8} />}
          {latest.error && <ErrorBox message={latest.error} />}
          {latest.data && (rows.length
            ? <Reveal><TxTable rows={rows} limit={8} freshAfter={baseline.current} /></Reveal>
            : <Empty message="No deals published yet. New deals appear here by themselves after the next pipeline run." />)}
        </div>
      </section>

      {/* ───────── Sectors ───────── */}
      <section className="grain bg-midnight text-white">
        <div className="mx-auto max-w-7xl px-4 py-20 md:px-6 md:py-28">
          <Reveal className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="display max-w-3xl text-3xl font-medium leading-tight md:text-5xl">Six sectors, one view of deal flow.</h2>
            <p className="hidden text-sm text-onnavy md:block">Scroll to browse →</p>
          </Reveal>
        </div>
        <Reveal delay={100} className="rail border-t border-white/15 pb-2 pl-4 pr-4 md:pl-6">
          {SECTORS.map((s) => (
            <Link key={s} to={`/transactions?sector=${encodeURIComponent(s)}`}
              className="group relative block w-[78vw] shrink-0 overflow-hidden border-b border-r border-white/15 px-7 py-10 transition-colors hover:bg-midnight-2 sm:w-[46vw] lg:w-[30vw]">
              <span aria-hidden="true" className="display pointer-events-none absolute -bottom-9 -right-3 text-[6rem] font-medium leading-none text-white/[0.07]">
                {a.data ? sectorCount(s) : ''}
              </span>
              <span className="absolute left-0 top-0 h-0.5 w-0 transition-all duration-300 group-hover:w-full" style={{ background: sectorColor(s) }} aria-hidden="true" />
              <span className="mb-3 inline-block h-2 w-2 rounded-full" style={{ background: sectorColor(s) }} aria-hidden="true" />
              <h3 className="display relative text-2xl font-medium leading-snug md:text-[26px]">{s}</h3>
              <p className="relative mt-3 max-w-xs text-sm text-onnavy">{SECTOR_NOTE[s]}</p>
              <p className="relative mt-6 text-sm font-medium text-white/80 transition-colors group-hover:text-white">
                {a.data ? `${sectorCount(s)} deal${sectorCount(s) === 1 ? '' : 's'}` : 'View deals'} →
              </p>
            </Link>
          ))}
        </Reveal>
      </section>

      {/* ───────── Analytics ───────── */}
      <section className="bg-midnight">
        <div className="mx-auto max-w-7xl px-4 py-20 md:px-6 md:py-28">
          <Reveal className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <h2 className="display max-w-2xl text-3xl font-medium leading-tight text-white md:text-5xl">Market activity</h2>
            <Link to="/analytics" className="text-sm font-medium text-teal-glow underline-offset-4 hover:underline">Full analytics</Link>
          </Reveal>
          {a.data && t && t.total === 0 && <Empty message="Charts appear here once deals are published." />}
          {a.data && t && t.total > 0 && (
            <div className="grid gap-5 lg:grid-cols-3">
              <Reveal className="lift rounded-sm bg-white p-5 lg:col-span-2">
                <h3 className="display mb-4 text-lg font-medium text-midnight">Transactions over time</h3>
                <ActivityArea data={a.data.monthly} xKey="month" />
              </Reveal>
              <Reveal delay={80} className="lift rounded-sm bg-white p-5">
                <h3 className="display mb-4 text-lg font-medium text-midnight">Deal types</h3>
                <SimpleBar horizontal height={260} data={a.data.types.map(x => ({ ...x, label: TYPE_LABELS[x.transaction_type] ?? x.transaction_type }))} xKey="label" />
              </Reveal>
              <Reveal className="lift rounded-sm bg-white p-5">
                <h3 className="display mb-4 text-lg font-medium text-midnight">By sector</h3>
                <SimpleBar horizontal height={260} data={a.data.sectors} xKey="sector" colorFor={r => sectorColor(r.sector)} />
              </Reveal>
              <Reveal delay={80} className="lift rounded-sm bg-white p-5">
                <h3 className="display mb-4 text-lg font-medium text-midnight">Most active investors</h3>
                {inv.data && inv.data.data.length > 0
                  ? <SimpleBar horizontal height={260} data={inv.data.data.slice(0, 8)} xKey="entity_name" />
                  : <p className="py-10 text-center text-sm text-muted">No investor activity yet.</p>}
              </Reveal>
              <Reveal delay={160} className="lift rounded-sm bg-white p-5">
                <h3 className="display mb-1 text-lg font-medium text-midnight">Disclosed values</h3>
                <p className="mb-4 text-xs text-muted">Grouped by currency and basis. Never added across groups.</p>
                {a.data.disclosedValueGroups.length === 0 ? <p className="py-6 text-sm text-muted">No deal values disclosed yet.</p> : (
                  <ul className="divide-y divide-rule text-sm">
                    {a.data.disclosedValueGroups.slice(0, 5).map((g, i) => (
                      <li key={i} className="flex items-baseline justify-between gap-3 py-2.5">
                        <span className="text-muted">{g.deals} deal{g.deals === 1 ? '' : 's'}, {BASIS[g.value_basis] ?? g.value_basis}</span>
                        <span className="num-mono money font-semibold">{[g.original_currency, new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(g.total), g.value_unit].filter(Boolean).join(' ')}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Reveal>
            </div>
          )}
          {t?.last_update && <p className="mt-6 text-xs text-onnavy">Last record change: {formatDate(t.last_update)}</p>}
        </div>
      </section>
    </div>
  )
}
