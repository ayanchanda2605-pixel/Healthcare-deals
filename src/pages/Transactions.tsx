import { useState } from 'react'
import { Empty, ErrorBox, Loading, PageHeader } from '../components/ui'
import TxTable from '../components/TxTable'
import { SECTORS, TxRow, TYPE_LABELS, useApi } from '../services/api'

const INITIAL = { q: '', sector: '', type: '', status: '', acquirer: '', target: '', from: '', to: '', minValue: '', maxValue: '' }
const inputCls = 'w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-accent-dark focus:outline-none'

export default function Transactions() {
  const [f, setF] = useState(INITIAL)
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState('date')
  const [dir, setDir] = useState('desc')
  const qs = new URLSearchParams({ page: String(page), pageSize: '25', sort, dir })
  Object.entries(f).forEach(([k, v]) => v && qs.set(k, v))
  const { data, error, loading } = useApi<{ total: number; pageSize: number; data: TxRow[] }>(`/api/transactions?${qs}`)
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  const set = (k: keyof typeof INITIAL) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setF({ ...f, [k]: e.target.value }); setPage(1) }

  return (
    <div>
      <PageHeader title="Transactions" subtitle="Published, reviewed healthcare transactions. Values are shown as reported; blank means undisclosed." />
      <div className="mb-4 grid gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5">
        <input className={inputCls} placeholder="Search title or summary" value={f.q} onChange={set('q')} />
        <select className={inputCls} value={f.sector} onChange={set('sector')}>
          <option value="">All sectors</option>{SECTORS.map(s => <option key={s}>{s}</option>)}
        </select>
        <select className={inputCls} value={f.type} onChange={set('type')}>
          <option value="">All types</option>{Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className={inputCls} value={f.status} onChange={set('status')}>
          <option value="">All statuses</option>
          {['announced', 'pending', 'completed', 'terminated', 'unknown'].map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <input className={inputCls} placeholder="Acquirer / investor" value={f.acquirer} onChange={set('acquirer')} />
        <input className={inputCls} placeholder="Target" value={f.target} onChange={set('target')} />
        <input className={inputCls} type="date" aria-label="From date" value={f.from} onChange={set('from')} />
        <input className={inputCls} type="date" aria-label="To date" value={f.to} onChange={set('to')} />
        <input className={inputCls} type="number" placeholder="Min value (as reported)" value={f.minValue} onChange={set('minValue')} />
        <input className={inputCls} type="number" placeholder="Max value (as reported)" value={f.maxValue} onChange={set('maxValue')} />
        <div className="flex gap-2 sm:col-span-2 lg:col-span-5">
          <select className={inputCls + ' max-w-48'} value={sort} onChange={e => setSort(e.target.value)}>
            <option value="date">Sort: date</option><option value="value">Sort: value</option><option value="title">Sort: title</option>
          </select>
          <button className="rounded border border-slate-300 px-3 text-sm hover:bg-slate-50" onClick={() => setDir(dir === 'desc' ? 'asc' : 'desc')}>{dir === 'desc' ? 'Descending' : 'Ascending'}</button>
          <button className="rounded border border-slate-300 px-3 text-sm hover:bg-slate-50" onClick={() => { setF(INITIAL); setPage(1) }}>Clear filters</button>
        </div>
      </div>
      <p className="mb-2 text-xs text-slate-500">Value filters compare the number as reported, so mixed currencies or units are not comparable. Use them with a currency in mind.</p>
      {loading && <Loading />}
      {error && <ErrorBox message={error} />}
      {data && (data.data.length ? <TxTable rows={data.data} /> : <Empty message="No transactions match these filters." />)}
      {data && data.total > 0 && (
        <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
          <span>{data.total} transactions</span>
          <div className="flex items-center gap-2">
            <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded border border-slate-300 px-3 py-1 disabled:opacity-40">Prev</button>
            <span>Page {page} of {pages}</span>
            <button disabled={page >= pages} onClick={() => setPage(page + 1)} className="rounded border border-slate-300 px-3 py-1 disabled:opacity-40">Next</button>
          </div>
        </div>
      )}
    </div>
  )
}
