import { Link } from 'react-router-dom'
import { Empty, ErrorBox, Loading, PageHeader } from '../components/ui'
import { formatDate, useApi } from '../services/api'

interface Row { entity_name: string; slug: string; entity_type: string; deals: number; latest_deal: string | null }

export default function Investors() {
  const { data, error, loading } = useApi<{ data: Row[] }>('/api/investors')
  return (
    <div>
      <PageHeader title="Investors and acquirers" subtitle="Ranked by number of published transactions as acquirer or investor. Only deals in this database are counted." />
      {loading && <Loading />}{error && <ErrorBox message={error} />}
      {data && (data.data.length === 0 ? <Empty message="No investors yet." /> : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2">Name</th><th>Type</th><th>Deals</th><th>Latest deal</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.data.map(r => (
                <tr key={r.slug} className="hover:bg-slate-50">
                  <td className="px-3 py-2"><Link className="font-medium text-navy-900 hover:underline" to={`/companies/${r.slug}`}>{r.entity_name}</Link></td>
                  <td className="capitalize">{r.entity_type.replace('_', ' ')}</td><td className="num">{r.deals}</td><td className="num">{formatDate(r.latest_deal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  )
}
