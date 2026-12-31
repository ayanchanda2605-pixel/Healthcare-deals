import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Empty, ErrorBox, PageHeader, btnCls, inputCls } from '../components/ui'
import { RowsSkeleton } from '../components/motion'
import TxTable from '../components/TxTable'
import { SECTORS, TxRow, TYPE_LABELS, useApi } from '../services/api'

const INITIAL = { q: '', sector: '', type: '', status: '', acquirer: '', target: '', from: '', to: '', minValue: '', maxValue: '' }

const today = () => new Date().toISOString().slice(0, 10)
const yearsAgo = (n: number) => { const d = new Date(); d.setFullYear(d.getFullYear() - n); return d.toISOString().slice(0, 10) }
const monthsAgo = (n: number) => { const d = new Date(); d.setMonth(d.getMonth() - n); return d.toISOString().slice(0, 10) }
// Coverage starts 1 Jan 2024. Presets only set `from`; `to` stays open so new deals keep showing.
const PERIODS: { label: string; from: string }[] = [
  { label: 'All time (since Jan 2024)', from: '' },
  { label: 'Last 6 months', from: monthsAgo(6) },
  { label: 'Last 12 months', from: yearsAgo(1) },
  { label: 'Year to date', from: `${new Date().getFullYear()}-01-01` },
  { label: '2024 onwards', from: '2024-01-01' },
  { label: '2025 onwards', from: '2025-01-01' },
  { label: '2026 onwards', from: '2026-01-01' },
]

export default function Transactions() {
  const [sp] = useSearchParams()
  const [f, setF] = useState({ ...INITIAL, sector: sp.get('sector') ?? '', type: sp.get('type') ?? '', q: sp.get('q') ?? '' })
  const [period, setPeriod] = useState(PERIODS[0].label)
  const [more, setMore] = useState(false)
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState('date')
  const [dir, setDir] = useState('desc')
  const qs = new URLSearchParams({ page: String(page), pageSize: '25', sort, dir })
  Object.entries(f).forEach(([k, v]) => v && qs.set(k, v))
  const { data, error, loading } = useApi<{ total: number; pageSize: number; data: TxRow[] }>(`/api/transactions?${qs}`)
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  const set = (k: keyof typeof INITIAL) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setF({ ...f, [k]: e.target.value }); setPage(1) }
  const active = Object.values(f).filter(Boolean).length

  return (
    <div>
      <PageHeader title="Transactions" subtitle="Every published deal. Undisclosed values are shown as undisclosed, never as zero." />
      <div className="sticky top-14 z-10 -mx-4 mb-4 border-b border-white/10 bg-midnight/95 px-4 py-3 backdrop-blur-sm md:-mx-6 md:px-6">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <input className={inputCls} placeholder="Search deals" aria-label="Search deals" value={f.q} onChange={set('q')} />
          <select className={inputCls} aria-label="Sector" value={f.sector} onChange={set('sector')}>
            <option value="">All sectors</option>{SECTORS.map(s => <option key={s}>{s}</option>)}
          </select>
          <select className={inputCls} aria-label="Deal type" value={f.type} onChange={set('type')}>
            <option value="">All deal types</option>{Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className={inputCls} aria-label="Time period" value={period} onChange={e => {
            const label = e.target.value
            const p = PERIODS.find(x => x.label === label)
            setPeriod(label)
            setF({ ...f, from: p?.from ?? '', to: '' })
            setPage(1)
          }}>
            {PERIODS.map(p => <option key={p.label} value={p.label}>{p.label}</option>)}
            {period === 'custom' && <option value="custom">Custom range</option>}
          </select>
          <div className="flex gap-2">
            <button className={btnCls + ' flex-1'} onClick={() => setMore(!more)} aria-expanded={more}>{more ? 'Fewer filters' : 'More filters'}</button>
            {active > 0 && <button className={btnCls} onClick={() => { setF(INITIAL); setPeriod(''); setPage(1) }}>Clear</button>}
          </div>
        </div>
        {more && (
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <select className={inputCls} aria-label="Status" value={f.status} onChange={set('status')}>
              <option value="">Any status</option>{['announced', 'pending', 'completed', 'terminated', 'unknown'].map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <input className={inputCls} placeholder="Buyer or investor" aria-label="Buyer or investor" value={f.acquirer} onChange={set('acquirer')} />
            <input className={inputCls} placeholder="Target" aria-label="Target" value={f.target} onChange={set('target')} />
            <div />
            <input className={inputCls} type="date" aria-label="From date" value={f.from} onChange={e => { setF({ ...f, from: e.target.value }); setPeriod('custom'); setPage(1) }} />
            <input className={inputCls} type="date" aria-label="To date" value={f.to} onChange={e => { setF({ ...f, to: e.target.value }); setPeriod('custom'); setPage(1) }} />
            <input className={inputCls} type="number" placeholder="Min value" aria-label="Minimum value" value={f.minValue} onChange={set('minValue')} />
            <input className={inputCls} type="number" placeholder="Max value" aria-label="Maximum value" value={f.maxValue} onChange={set('maxValue')} />
            <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
              <select className={inputCls + ' max-w-48'} aria-label="Sort by" value={sort} onChange={e => setSort(e.target.value)}>
                <option value="date">Sort by date</option><option value="value">Sort by value</option><option value="title">Sort by title</option>
              </select>
              <button className={btnCls} onClick={() => setDir(dir === 'desc' ? 'asc' : 'desc')}>{dir === 'desc' ? 'High to low' : 'Low to high'}</button>
            </div>
            <p className="text-xs text-onnavy sm:col-span-2 lg:col-span-4">Value filters compare the number as reported. Rupee crore and US dollar million are not converted, so use them with one currency in mind.</p>
          </div>
        )}
      </div>
      {loading && !data && <RowsSkeleton rows={8} />}
      {error && <ErrorBox message={error} />}
      {data && (data.data.length ? <TxTable rows={data.data} /> : <Empty message="No deals match these filters. Clear a filter to see more." />)}
      {data && data.total > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-onnavy">
          <span className="num">{data.total} deals{' '}
            <span className="text-onnavy/70">
              ({f.from || 'Jan 2024'} to {f.to || 'present'})
            </span>
          </span>
          <div className="flex items-center gap-2">
            <button disabled={page <= 1} onClick={() => setPage(page - 1)} className={btnCls}>Previous</button>
            <span className="num">Page {page} of {pages}</span>
            <button disabled={page >= pages} onClick={() => setPage(page + 1)} className={btnCls}>Next</button>
          </div>
        </div>
      )}
    </div>
  )
}
