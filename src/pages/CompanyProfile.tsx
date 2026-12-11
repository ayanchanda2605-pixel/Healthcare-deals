import { Link, useParams } from 'react-router-dom'
import { Card, Empty, ErrorBox, Loading, PageHeader, SectorTag } from '../components/ui'
import { TYPE_LABELS, formatDate, formatValue, useApi } from '../services/api'

interface Profile {
  entity: { entity_name: string; website: string | null; headquarters: string | null; primary_sector: string | null; description: string | null; entity_type: string }
  counterparties?: { entity_name: string; slug: string; entity_type: string; deals: number }[]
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
      <Link to="/companies" className="text-sm text-teal-glow hover:underline">All companies</Link>
      <div className="mt-3"><PageHeader title={e.entity_name} subtitle={[e.primary_sector, e.headquarters].filter(Boolean).join(' · ') || undefined} /></div>
      <Card title="Overview" className="mb-5"><dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div><dt className="text-xs text-muted">Sector</dt><dd><SectorTag sector={e.primary_sector} /></dd></div>
        <div><dt className="text-xs text-muted">Type</dt><dd className="capitalize">{e.entity_type.replace('_', ' ')}</dd></div>
        <div><dt className="text-xs text-muted">Headquarters</dt><dd>{e.headquarters ?? 'Not stated'}</dd></div>
        <div><dt className="text-xs text-muted">Deals</dt><dd className="num">{data.transactions.length}</dd></div>
      </dl>
      <p className="mt-3 text-xs text-muted">Financial and operating details are not collected. Only transaction data from public sources is shown.</p></Card>
      {e.description && <p className="mb-4 max-w-2xl text-sm text-onnavy">{e.description}</p>}
      {e.website && <p className="mb-4 text-sm"><a className="text-teal-glow hover:underline" href={e.website} target="_blank" rel="noopener noreferrer">{e.website}</a></p>}
      <Card title="Investors and counterparties" className="mb-5">
        {data.counterparties && data.counterparties.length > 0 ? (
          <ul className="grid gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
            {data.counterparties.map(c => (
              <li key={c.slug} className="flex items-baseline justify-between gap-3 border-b border-rule py-2 text-sm">
                <Link className="font-medium text-midnight hover:text-teal-deep hover:underline" to={`/companies/${c.slug}`}>{c.entity_name}</Link>
                <span className="num text-xs text-muted">{c.deals} deal{c.deals === 1 ? '' : 's'}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted">No counterparties recorded in published deals.</p>}
      </Card>
      <Card title="Transaction history">
        {data.transactions.length === 0 ? <Empty message="No published deals." /> : (
          <ul className="divide-y divide-rule">
            {data.transactions.map(t => (
              <li key={t.transaction_id} className="grid gap-x-4 gap-y-1 py-3 md:grid-cols-[92px_1fr_140px_150px] md:items-center">
                <span className="num text-[13px] text-muted">{formatDate(t.announcement_date)}</span>
                <div><Link className="font-medium text-midnight hover:text-teal-deep hover:underline" to={`/transactions/${t.transaction_id}`}>{t.transaction_title}</Link>
                  <div className="text-xs capitalize text-muted">{t.party_role.replace('_', ' ')} · {TYPE_LABELS[t.transaction_type] ?? t.transaction_type}</div></div>
                <span className="hidden md:block" />
                <span className={`num-mono text-sm md:text-right ${t.transaction_value != null ? 'money font-semibold' : 'text-muted'}`}>{formatValue(t.transaction_value, t.original_currency, t.value_unit)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
