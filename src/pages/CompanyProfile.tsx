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
  if (loading && !data) return <Loading />
  if (error || !data) return <ErrorBox message={error ?? 'Company not found'} />
  const e = data.entity
  return (
    <div>
      <Link to="/companies" className="text-sm text-pine-deep hover:underline">All companies</Link>
      <div className="mt-3"><PageHeader title={e.entity_name} subtitle={[e.primary_sector, e.headquarters].filter(Boolean).join(' · ') || undefined} /></div>
      {e.description && <p className="mb-4 max-w-2xl text-sm">{e.description}</p>}
      {e.website && <p className="mb-4 text-sm"><a className="text-pine-deep hover:underline" href={e.website} target="_blank" rel="noopener noreferrer">{e.website}</a></p>}
      <Card title="Deal history">
        {data.transactions.length === 0 ? <Empty message="No published deals." /> : (
          <ul className="divide-y divide-rule">
            {data.transactions.map(t => (
              <li key={t.transaction_id} className="grid gap-x-4 gap-y-1 py-3 md:grid-cols-[92px_1fr_140px_150px] md:items-center">
                <span className="num text-[13px] text-muted">{formatDate(t.announcement_date)}</span>
                <div><Link className="font-medium text-ink hover:text-pine-deep hover:underline" to={`/transactions/${t.transaction_id}`}>{t.transaction_title}</Link>
                  <div className="text-xs capitalize text-muted">{t.party_role.replace('_', ' ')} · {TYPE_LABELS[t.transaction_type] ?? t.transaction_type}</div></div>
                <span className="hidden md:block" />
                <span className="num text-sm md:text-right">{formatValue(t.transaction_value, t.original_currency, t.value_unit)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
