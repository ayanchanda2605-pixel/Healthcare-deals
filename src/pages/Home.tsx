import { useRef } from 'react'
import { Link } from 'react-router-dom'
import HeroNetwork from '../components/HeroNetwork'
import TxTable from '../components/TxTable'
import { ActivityArea, SimpleBar } from '../components/Charts'
import { CountUp, Reveal, RowsSkeleton, Skeleton } from '../components/motion'
import { Empty, ErrorBox } from '../components/ui'
import { SECTORS, TxRow, TYPE_LABELS, formatDate, timeAgo, useApi, useLive } from '../services/api'

interface Group { original_currency: string | null; value_unit: string | null; value_basis: string; deals: number; total: number }
interface Analytics {
  totals: { total: number; with_value: number; pe_vc: number; investors?: number; companies?: number; last_update: string | null }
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

  return (
    <div>
      {/* ───────── Hero ───────── */}
      <section className="relative isolate overflow-hidden bg-midnight text-white">
        <div className="absolute inset-0 -z-10 opacity-90 [mask-image:linear-gradient(to_right,transparent,black_35%)]"><HeroNetwork /></div>
        <div className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-midnight to-transparent" />
        <div className="mx-auto flex min-h-[92svh] max-w-7xl flex-col justify-center px-4 pb-24 pt-32 md:px-6">
          <p className="hero-rise mb-6 flex items-center gap-2 text-sm text-onnavy" style={{ ['--d' as any]: '100ms' }} aria-live="polite">
            <span className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-teal-glow" />
            {checkedAt ? `Live. Pipeline ran ${timeAgo(status?.lastSuccessfulRun)}.` : 'Connecting…'}
          </p>
          <h1 className="hero-rise display text-[clamp(2.6rem,8.2vw,6.6rem)] font-semibold uppercase leading-[0.98] tracking-[-0.035em]" style={{ ['--d' as any]: '200ms' }}>
            India Healthcare<br />Deal Intelligence
          </h1>
          <p className="hero-rise mt-7 max-w-xl text-lg text-onnavy md:text-xl" style={{ ['--d' as any]: '420ms' }}>
            Tracking Transactions. Understanding Healthcare Deal Flow.
          </p>
          <div className="hero-rise mt-9 flex flex-wrap gap-3" style={{ ['--d' as any]: '600ms' }}>
            <Link to="/transactions" className={`${cta} bg-white text-midnight hover:bg-teal-soft`}>Explore Transactions</Link>
            <a href="#market" className={`${cta} border border-white/30 text-white hover:border-white hover:bg-white/10`}>View Market Intelligence</a>
          </div>
        </div>
      </section>

      {/* ───────── Market intelligence ───────── */}
      <section id="market" className="scroll-mt-14 bg-paper">
        <div className="mx-auto max-w-7xl px-4 py-20 md:px-6 md:py-28">
          <Reveal><h2 className="display max-w-2xl text-3xl font-semibold leading-tight text-midnight md:text-5xl">The market so far, from published deals only.</h2></Reveal>
          {a.error && <div className="mt-8"><ErrorBox message={a.error} /></div>}
          <dl className="mt-12 grid gap-px overflow-hidden rounded-sm border border-rule bg-rule sm:grid-cols-2 lg:grid-cols-4">
            {[
              { k: 'Transactions tracked', v: t ? <CountUp value={t.total} /> : null, n: t ? `${t.with_value} with a disclosed value` : '' },
              { k: top ? `Disclosed value, ${top.original_currency ?? ''} ${top.value_unit ?? ''}`.replace(/\s+/g, ' ').trim() : 'Disclosed value',
                v: t ? (top ? <CountUp value={top.total} /> : <span className="text-muted">None yet</span>) : null,
                n: top ? `${top.deals} deals, ${BASIS[top.value_basis] ?? top.value_basis}. Other currencies and bases are never added in.` : 'Undisclosed values are left out, never counted as zero.' },
              { k: 'Active investors and buyers', v: t && t.investors !== undefined ? <CountUp value={t.investors} /> : t ? '—' : null, n: 'Named in at least one published deal' },
              { k: 'Companies covered', v: t && t.companies !== undefined ? <CountUp value={t.companies} /> : t ? '—' : null, n: 'Targets and issuers in published deals' },
            ].map((m, i) => (
              <Reveal key={m.k} delay={i * 90} className="bg-white px-6 py-8">
                <dt className="text-sm text-muted">{m.k}</dt>
                <dd className="display mt-3 text-5xl font-semibold leading-none text-midnight md:text-[56px]">{m.v ?? <Skeleton className="h-12 w-32" />}</dd>
                <p className="mt-4 text-xs leading-relaxed text-muted">{m.n}</p>
              </Reveal>
            ))}
          </dl>
        </div>
      </section>

      {/* ───────── Latest transactions ───────── */}
      <section className="bg-white">
        <div className="mx-auto max-w-7xl px-4 py-20 md:px-6 md:py-24">
          <Reveal className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="display text-3xl font-semibold leading-tight text-midnight md:text-5xl">Latest transactions</h2>
              <p className="mt-3 text-sm text-muted" aria-live="polite">New deals appear here without a reload. {checkedAt ? 'Checked just now.' : ''}</p>
            </div>
            <Link to="/transactions" className="text-sm font-medium text-teal-deep underline-offset-4 hover:underline">All transactions</Link>
          </Reveal>
          {latest.loading && !latest.data && <RowsSkeleton rows={8} />}
          {latest.error && <ErrorBox message={latest.error} />}
          {latest.data && (rows.length
            ? <Reveal><TxTable rows={rows} limit={8} freshAfter={baseline.current} /></Reveal>
            : <Empty message="No deals published yet. New deals appear here by themselves after the next pipeline run." />)}
        </div>
      </section>

      {/* ───────── Sectors ───────── */}
      <section className="bg-midnight text-white">
        <div className="mx-auto max-w-7xl px-4 py-20 md:px-6 md:py-28">
          <Reveal><h2 className="display max-w-3xl text-3xl font-semibold leading-tight md:text-5xl">Six sectors, one view of deal flow.</h2></Reveal>
          <ul className="mt-12 grid border-t border-white/15 md:grid-cols-2 lg:grid-cols-3">
            {SECTORS.map((s, i) => (
              <Reveal as="li" key={s} delay={(i % 3) * 80} className="border-b border-white/15 md:border-r md:[&:nth-child(2n)]:border-r-0 lg:[&:nth-child(2n)]:border-r lg:[&:nth-child(3n)]:border-r-0">
                <Link to={`/transactions?sector=${encodeURIComponent(s)}`} className="group relative block h-full px-1 py-8 transition-colors hover:bg-midnight-2 md:px-7">
                  <span className="absolute left-0 top-0 h-0.5 w-0 bg-teal-glow transition-all duration-300 group-hover:w-full" aria-hidden="true" />
                  <div className="flex items-start justify-between gap-4">
                    <h3 className="display text-2xl font-semibold leading-snug md:text-[28px]">{s}</h3>
                    <span className="num display text-4xl font-semibold text-teal-glow">{a.data ? sectorCount(s) : '·'}</span>
                  </div>
                  <p className="mt-3 max-w-xs text-sm text-onnavy">{SECTOR_NOTE[s]}</p>
                  <p className="mt-6 text-sm font-medium text-white/80 transition-colors group-hover:text-white">View {a.data ? `${sectorCount(s)} deal${sectorCount(s) === 1 ? '' : 's'}` : 'deals'}</p>
                </Link>
              </Reveal>
            ))}
          </ul>
        </div>
      </section>

      {/* ───────── Analytics ───────── */}
      <section className="bg-paper">
        <div className="mx-auto max-w-7xl px-4 py-20 md:px-6 md:py-28">
          <Reveal className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <h2 className="display max-w-2xl text-3xl font-semibold leading-tight text-midnight md:text-5xl">Market activity</h2>
            <Link to="/analytics" className="text-sm font-medium text-teal-deep underline-offset-4 hover:underline">Full analytics</Link>
          </Reveal>
          {a.data && t && t.total === 0 && <Empty message="Charts appear here once deals are published." />}
          {a.data && t && t.total > 0 && (
            <div className="grid gap-5 lg:grid-cols-3">
              <Reveal className="rounded-sm border border-rule bg-white p-5 lg:col-span-2">
                <h3 className="display mb-4 text-lg font-semibold text-midnight">Transactions over time</h3>
                <ActivityArea data={a.data.monthly} xKey="month" />
              </Reveal>
              <Reveal delay={80} className="rounded-sm border border-rule bg-white p-5">
                <h3 className="display mb-4 text-lg font-semibold text-midnight">Deal types</h3>
                <SimpleBar horizontal height={260} data={a.data.types.map(x => ({ ...x, label: TYPE_LABELS[x.transaction_type] ?? x.transaction_type }))} xKey="label" />
              </Reveal>
              <Reveal className="rounded-sm border border-rule bg-white p-5">
                <h3 className="display mb-4 text-lg font-semibold text-midnight">By sector</h3>
                <SimpleBar horizontal height={260} data={a.data.sectors} xKey="sector" />
              </Reveal>
              <Reveal delay={80} className="rounded-sm border border-rule bg-white p-5">
                <h3 className="display mb-4 text-lg font-semibold text-midnight">Most active investors</h3>
                {inv.data && inv.data.data.length > 0
                  ? <SimpleBar horizontal height={260} data={inv.data.data.slice(0, 8)} xKey="entity_name" />
                  : <p className="py-10 text-center text-sm text-muted">No investor activity yet.</p>}
              </Reveal>
              <Reveal delay={160} className="rounded-sm border border-rule bg-white p-5">
                <h3 className="display mb-1 text-lg font-semibold text-midnight">Disclosed values</h3>
                <p className="mb-4 text-xs text-muted">Grouped by currency and basis. Never added across groups.</p>
                {a.data.disclosedValueGroups.length === 0 ? <p className="py-6 text-sm text-muted">No deal values disclosed yet.</p> : (
                  <ul className="divide-y divide-rule text-sm">
                    {a.data.disclosedValueGroups.slice(0, 5).map((g, i) => (
                      <li key={i} className="flex items-baseline justify-between gap-3 py-2.5">
                        <span className="text-muted">{g.deals} deal{g.deals === 1 ? '' : 's'}, {BASIS[g.value_basis] ?? g.value_basis}</span>
                        <span className="num font-semibold text-midnight">{[g.original_currency, new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(g.total), g.value_unit].filter(Boolean).join(' ')}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Reveal>
            </div>
          )}
          {t?.last_update && <p className="mt-6 text-xs text-muted">Last record change: {formatDate(t.last_update)}</p>}
        </div>
      </section>
    </div>
  )
}
