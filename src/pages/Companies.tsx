import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Empty, ErrorBox, Loading, PageHeader, SectorTag, inputCls } from '../components/ui'
import { useApi } from '../services/api'

interface Row { entity_name: string; slug: string; primary_sector: string | null; headquarters: string | null; deals: number }

export default function Companies() {
  const [q, setQ] = useState('')
  const { data, error, loading } = useApi<{ data: Row[] }>(`/api/companies?q=${encodeURIComponent(q)}`)
  return (
    <div>
      <PageHeader title="Companies" subtitle="Every company named in a published deal." />
      <input className={inputCls + ' mb-5 max-w-sm'} placeholder="Search companies" aria-label="Search companies" value={q} onChange={e => setQ(e.target.value)} />
      {loading && !data && <Loading />}{error && <ErrorBox message={error} />}
      {data && (data.data.length === 0 ? <Empty message="No companies match." /> : (
        <ul className="grid gap-px overflow-hidden rounded-sm bg-white/10 sm:grid-cols-2 lg:grid-cols-3">
          {data.data.map(c => (
            <li key={c.slug} className="bg-white">
              <Link to={`/companies/${c.slug}`} className="block px-4 py-3 hover:bg-teal-soft/50">
                <div className="font-medium text-ink">{c.entity_name}</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted"><SectorTag sector={c.primary_sector} /> · <span className="num">{c.deals}</span> deal{c.deals === 1 ? '' : 's'}</div>
              </Link>
            </li>
          ))}
        </ul>
      ))}
    </div>
  )
}
