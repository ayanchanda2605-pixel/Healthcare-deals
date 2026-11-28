import { Link, useParams } from 'react-router-dom'
import { Card, Empty, ErrorBox, Loading, PageHeader } from '../components/ui'
import { TYPE_LABELS, formatDate, formatValue, useApi } from '../services/api'

interface Profile {
  entity: { entity_name: string; website: string | null; headquarters: string | null; primary_sector: string | null; description: string | null; entity_type: string }
  transactions: { transaction_id: number; transaction_title: string; transaction_type: string; announcement_date: string | null; transaction_value: number | null; original_currency: string | null; value_unit: string | null; party_role: string }[]
}

export default function CompanyProfile() {
  const { slug } = useParams()
  const { data, error, loading } = useApi<Profile>(`/api/companies/${slug}`)
  if (loading) return <Loading />
  if (error || !data) return <ErrorBox message={error ?? 'Not found'} />
  const e = data.entity
  return (
    <div>
      <Link to="/companies" className="text-sm text-accent-dark hover:underline">← Companies</Link>
      <div className="mt-3"><PageHeader title={e.entity_name} subtitle={[e.primary_sector, e.headquarters].filter(Boolean).join(' · ') || undefined} /></div>
      {e.description && <p className="mb-4 text-sm">{e.description}</p>}
      {e.website && <p className="mb-4 text-sm"><a className="text-accent-dark hover:underline" href={e.website} target="_blank" rel="noopener noreferrer">{e.website}</a></p>}
      <Card title="Transaction history">
        {data.transactions.length === 0 ? <Empty message="No published transactions." /> : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-slate-500"><tr><th className="py-1">Date</th><th>Transaction</th><th>Role</th><th>Type</th><th>Value</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.transactions.map(t => (
                <tr key={t.transaction_id}>
                  <td className="num py-2 pr-3 whitespace-nowrap">{formatDate(t.announcement_date)}</td>
                  <td className="pr-3"><Link className="font-medium text-navy-900 hover:underline" to={`/transactions/${t.transaction_id}`}>{t.transaction_title}</Link></td>
                  <td className="pr-3 capitalize">{t.party_role.replace('_', ' ')}</td>
                  <td className="pr-3">{TYPE_LABELS[t.transaction_type] ?? t.transaction_type}</td>
                  <td className="num">{formatValue(t.transaction_value, t.original_currency, t.value_unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  )
}
