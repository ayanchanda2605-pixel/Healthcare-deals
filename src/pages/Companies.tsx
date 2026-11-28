import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Empty, ErrorBox, Loading, PageHeader } from '../components/ui'
import { useApi } from '../services/api'

interface Row { entity_name: string; slug: string; primary_sector: string | null; headquarters: string | null; deals: number }

export default function Companies() {
  const [q, setQ] = useState('')
  const { data, error, loading } = useApi<{ data: Row[] }>(`/api/companies?q=${encodeURIComponent(q)}`)
  return (
    <div>
      <PageHeader title="Companies" subtitle="Companies that appear in published transaction records." />
      <input className="mb-4 w-full max-w-sm rounded border border-slate-300 bg-white px-3 py-2 text-sm" placeholder="Search companies" value={q} onChange={e => setQ(e.target.value)} />
      {loading && <Loading />}{error && <ErrorBox message={error} />}
      {data && (data.data.length === 0 ? <Empty message="No companies found." /> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.data.map(c => (
            <Link key={c.slug} to={`/companies/${c.slug}`} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm transition hover:border-accent-dark">
              <div className="font-medium text-navy-900">{c.entity_name}</div>
              <div className="mt-1 text-xs text-slate-500">{c.primary_sector ?? 'Sector not stated'} · {c.deals} deal{c.deals === 1 ? '' : 's'}</div>
            </Link>
          ))}
        </div>
      ))}
    </div>
  )
}
