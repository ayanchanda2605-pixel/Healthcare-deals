import { Card, Empty, ErrorBox, Loading, PageHeader } from '../components/ui'
import { SimpleBar } from '../components/Charts'
import { BASIS_LABELS, TRUST, TYPE_LABELS, formatValue, sectorColor, useApi } from '../services/api'
import { Link } from 'react-router-dom'

interface A {
  totals: { total: number; with_value: number }
  monthly: { month: string; deals: number }[]
  quarterly: { quarter: string; deals: number }[]
  sectors: { sector: string; deals: number }[]
  types: { transaction_type: string; deals: number }[]
  pevc: { month: string; transaction_type: string; deals: number }[]
  largest: { transaction_id: number; transaction_title: string; transaction_value: number; original_currency: string | null; value_unit: string | null; value_basis: string }[]
  trust?: { trust_level: string; deals: number }[]
  disclosedValueGroups: { original_currency: string | null; value_unit: string | null; value_basis: string; deals: number; total: number }[]
}

export default function Analytics() {
  const { data, error, loading } = useApi<A>('/api/analytics')
  if (loading && !data) return <Loading />
  if (error || !data) return <ErrorBox message={error ?? 'No data'} />
  if (data.totals.total === 0) return <div><PageHeader title="Analytics" /><Empty message="Analytics appear once transactions are published." /></div>
  const pevc = Object.values(data.pevc.reduce<Record<string, any>>((acc, r) => {
    acc[r.month] ??= { month: r.month, deals: 0 }; acc[r.month].deals += r.deals; return acc
  }, {}))
  return (
    <div className="space-y-4">
      <PageHeader title="Analytics" subtitle={`${data.totals.total} published deals, ${data.totals.with_value} with a disclosed value. Undisclosed values are left out of value figures. They are never counted as zero.`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Deals per month"><SimpleBar data={data.monthly} xKey="month" /></Card>
        <Card title="Deals per quarter"><SimpleBar data={data.quarterly} xKey="quarter" /></Card>
        <Card title="By sector"><SimpleBar horizontal data={data.sectors} xKey="sector" colorFor={r => sectorColor(r.sector)} /></Card>
        <Card title="By deal type"><SimpleBar horizontal data={data.types.map(x => ({ ...x, label: TYPE_LABELS[x.transaction_type] ?? x.transaction_type }))} xKey="label" /></Card>
        <Card title="PE and VC deals per month" className="lg:col-span-2">{pevc.length ? <SimpleBar data={pevc} xKey="month" /> : <Empty message="No PE/VC deals yet." />}</Card>
        {data.trust && data.trust.length > 0 && (
          <Card title="How well sourced" className="lg:col-span-2">
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {data.trust.map(t => (
                <li key={t.trust_level}><div className="num display text-2xl font-semibold">{t.deals}</div>
                  <div className="text-xs text-muted">{TRUST[t.trust_level]?.label ?? t.trust_level}</div></li>
              ))}
            </ul>
          </Card>
        )}
      </div>
      <Card title="Largest disclosed deals (as reported, not converted)">
        <table className="w-full text-sm"><tbody className="divide-y divide-rule">
          {data.largest.map(l => (
            <tr key={l.transaction_id}><td className="py-2"><Link className="font-medium text-midnight hover:text-teal-deep hover:underline" to={`/transactions/${l.transaction_id}`}>{l.transaction_title}</Link></td>
              <td className="num-mono money text-right font-semibold">{formatValue(l.transaction_value, l.original_currency, l.value_unit)}</td><td className="pl-3 text-xs text-muted">{BASIS_LABELS[l.value_basis]}</td></tr>
          ))}</tbody></table>
        <p className="mt-3 text-xs text-muted">The ranking sorts raw numbers, so it is only reliable within one currency and unit. No currency conversion is applied.</p>
      </Card>
      <Card title="Disclosed value totals, kept separate by currency, unit and basis">
        <table className="w-full text-sm">
          <thead className="text-left text-xs font-medium text-muted"><tr><th>Currency</th><th>Unit</th><th>Basis</th><th>Deals</th><th className="text-right">Sum</th></tr></thead>
          <tbody className="divide-y divide-rule">
            {data.disclosedValueGroups.map((g, i) => (
              <tr key={i}><td className="py-2">{g.original_currency ?? '—'}</td><td>{g.value_unit ?? '—'}</td><td>{BASIS_LABELS[g.value_basis]}</td><td className="num">{g.deals}</td><td className="num-mono money text-right font-semibold">{new Intl.NumberFormat('en-IN').format(g.total)}</td></tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
