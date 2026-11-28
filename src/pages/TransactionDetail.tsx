import { Link, useParams } from 'react-router-dom'
import { Card, ErrorBox, Loading, PageHeader, Badge } from '../components/ui'
import { BASIS_LABELS, TYPE_LABELS, formatDate, formatValue, useApi } from '../services/api'

interface Detail {
  transaction: Record<string, any>
  parties: { entity_name: string; slug: string; party_role: string; stake_percentage: number | null }[]
  sources: { headline: string; publisher: string; canonical_url: string; publication_date: string | null; source_role: string }[]
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex justify-between gap-4 border-b border-slate-100 py-2 text-sm last:border-0"><dt className="text-slate-500">{k}</dt><dd className="num text-right font-medium text-slate-800">{v}</dd></div>
}

export default function TransactionDetail() {
  const { id } = useParams()
  const { data, error, loading } = useApi<Detail>(`/api/transactions/${id}`)
  if (loading) return <Loading />
  if (error || !data) return <ErrorBox message={error ?? 'Not found'} />
  const t = data.transaction
  return (
    <div>
      <Link to="/transactions" className="text-sm text-accent-dark hover:underline">← All transactions</Link>
      <div className="mt-3"><PageHeader title={t.transaction_title} /></div>
      <div className="mb-4 flex flex-wrap gap-2"><Badge>{TYPE_LABELS[t.transaction_type] ?? t.transaction_type}</Badge>{t.primary_sector && <Badge>{t.primary_sector}</Badge>}</div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Terms" className="lg:col-span-1">
          <dl>
            <Row k="Announced" v={formatDate(t.announcement_date)} />
            <Row k="Agreement" v={formatDate(t.agreement_date)} />
            <Row k="Completion" v={formatDate(t.completion_date)} />
            <Row k="Status" v={<span className="capitalize">{t.transaction_status}</span>} />
            <Row k="Deal value" v={formatValue(t.transaction_value, t.original_currency, t.value_unit)} />
            <Row k="Value basis" v={BASIS_LABELS[t.value_basis] ?? t.value_basis} />
            <Row k="Stake" v={t.stake_percentage != null ? `${t.stake_percentage}%` : 'Undisclosed'} />
            <Row k="Investment amount" v={formatValue(t.investment_amount, t.original_currency, t.value_unit)} />
            <Row k="Sources" v={t.corroboration_count} />
            <Row k="Last updated" v={formatDate(t.updated_at)} />
          </dl>
        </Card>
        <div className="space-y-4 lg:col-span-2">
          <Card title="Summary"><p className="text-sm leading-relaxed">{t.transaction_summary ?? 'No summary available.'}</p>
            {t.strategic_rationale && <p className="mt-3 text-sm text-slate-600"><span className="font-medium">Rationale reported: </span>{t.strategic_rationale}</p>}
          </Card>
          <Card title="Parties">
            <ul className="space-y-1 text-sm">
              {data.parties.map((p, i) => (
                <li key={i}><span className="mr-2 inline-block w-28 text-slate-500 capitalize">{p.party_role.replace('_', ' ')}</span>
                  <Link className="font-medium text-navy-900 hover:underline" to={`/companies/${p.slug}`}>{p.entity_name}</Link></li>
              ))}
            </ul>
          </Card>
          <Card title="Source publications">
            <ul className="space-y-2 text-sm">
              {data.sources.map((s, i) => (
                <li key={i}><a className="font-medium text-accent-dark hover:underline" href={s.canonical_url} target="_blank" rel="noopener noreferrer">{s.headline}</a>
                  <div className="text-xs text-slate-500">{s.publisher} · {formatDate(s.publication_date)}</div></li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  )
}
