import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Empty, ErrorBox, PageHeader, btnCls, inputCls } from '../components/ui'
import { RowsSkeleton } from '../components/motion'
import TxTable from '../components/TxTable'
import { SECTORS, TxRow, TYPE_LABELS, useApi } from '../services/api'

const INITIAL = { q: '', sector: '', type: '', status: '', acquirer: '', target: '', from: '', to: '', minValue: '', maxValue: '' }

export default function Transactions() {
  const [sp] = useSearchParams()
  const [f, setF] = useState({ ...INITIAL, sector: sp.get('sector') ?? '', type: sp.get('type') ?? '', q: sp.get('q') ?? '' })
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
          <div className="flex gap-2">
            <button className={btnCls + ' flex-1'} onClick={() => setMore(!more)} aria-expanded={more}>{more ? 'Fewer filters' : 'More filters'}</button>
            {active > 0 && <button className={btnCls} onClick={() => { setF(INITIAL); setPage(1) }}>Clear</button>}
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
            <input className={inputCls} type="date" aria-label="From date" value={f.from} onChange={set('from')} />
            <input className={inputCls} type="date" aria-label="To date" value={f.to} onChange={set('to')} />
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
          <span className="num">{data.total} deals</span>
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
