import { Link } from 'react-router-dom'
import { Empty, ErrorBox, Loading, PageHeader } from '../components/ui'
import { formatDate, useApi } from '../services/api'

interface Row { entity_name: string; slug: string; entity_type: string; deals: number; latest_deal: string | null }

export default function Investors() {
  const { data, error, loading } = useApi<{ data: Row[] }>('/api/investors')
  return (
    <div>
      <PageHeader title="Buyers and investors" subtitle="Ranked by the number of deals they appear in here. Only deals in this database are counted, so this is not a market league table." />
      {loading && !data && <Loading />}{error && <ErrorBox message={error} />}
      {data && (data.data.length === 0 ? <Empty message="No investors yet." /> : (
        <div className="overflow-hidden rounded-sm border border-rule bg-white">
          <div className="hidden grid-cols-[40px_1fr_160px_70px_110px] gap-4 border-b border-rule bg-paper px-4 py-2 text-xs font-medium text-muted md:grid">
            <div>#</div><div>Name</div><div>Type</div><div className="text-right">Deals</div><div className="text-right">Latest</div>
          </div>
          <ol className="divide-y divide-rule">
            {data.data.map((r, i) => (
              <li key={r.slug} className="grid grid-cols-[28px_1fr_auto] gap-x-4 px-4 py-2.5 md:grid-cols-[40px_1fr_160px_70px_110px] md:items-center">
                <span className="num text-sm text-muted">{i + 1}</span>
                <Link className="font-medium text-midnight hover:text-teal-deep hover:underline" to={`/companies/${r.slug}`}>{r.entity_name}</Link>
                <span className="hidden text-sm capitalize text-muted md:block">{r.entity_type.replace('_', ' ')}</span>
                <span className="num text-right text-sm">{r.deals}</span>
                <span className="num hidden text-right text-[13px] text-muted md:block">{formatDate(r.latest_deal)}</span>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  )
}
