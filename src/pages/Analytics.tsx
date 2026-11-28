import { Card, Empty, ErrorBox, Loading, PageHeader } from '../components/ui'
import { SimpleBar } from '../components/Charts'
import { BASIS_LABELS, TYPE_LABELS, formatValue, useApi } from '../services/api'
import { Link } from 'react-router-dom'

interface A {
  totals: { total: number; with_value: number }
  monthly: { month: string; deals: number }[]
  quarterly: { quarter: string; deals: number }[]
  sectors: { sector: string; deals: number }[]
  types: { transaction_type: string; deals: number }[]
  pevc: { month: string; transaction_type: string; deals: number }[]
  largest: { transaction_id: number; transaction_title: string; transaction_value: number; original_currency: string | null; value_unit: string | null; value_basis: string }[]
  disclosedValueGroups: { original_currency: string | null; value_unit: string | null; value_basis: string; deals: number; total: number }[]
}

export default function Analytics() {
  const { data, error, loading } = useApi<A>('/api/analytics')
  if (loading) return <Loading />
  if (error || !data) return <ErrorBox message={error ?? 'No data'} />
  if (data.totals.total === 0) return <div><PageHeader title="Analytics" /><Empty message="Analytics appear once transactions are published." /></div>
  const pevc = Object.values(data.pevc.reduce<Record<string, any>>((acc, r) => {
    acc[r.month] ??= { month: r.month, deals: 0 }; acc[r.month].deals += r.deals; return acc
  }, {}))
  return (
    <div className="space-y-4">
      <PageHeader title="Analytics" subtitle={`${data.totals.total} published transactions, ${data.totals.with_value} with a disclosed value. Undisclosed values are excluded from value figures, never counted as zero.`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Monthly deal volume"><SimpleBar data={data.monthly} xKey="month" /></Card>
        <Card title="Quarterly deal volume"><SimpleBar data={data.quarterly} xKey="quarter" /></Card>
        <Card title="Sector activity"><SimpleBar horizontal data={data.sectors} xKey="sector" /></Card>
        <Card title="Transaction types"><SimpleBar horizontal data={data.types.map(x => ({ ...x, label: TYPE_LABELS[x.transaction_type] ?? x.transaction_type }))} xKey="label" /></Card>
        <Card title="PE / VC deals by month" className="lg:col-span-2">{pevc.length ? <SimpleBar data={pevc} xKey="month" /> : <Empty message="No PE/VC deals yet." />}</Card>
      </div>
      <Card title="Largest disclosed transactions (as reported, not converted)">
        <table className="w-full text-sm"><tbody className="divide-y divide-slate-100">
          {data.largest.map(l => (
            <tr key={l.transaction_id}><td className="py-2"><Link className="font-medium text-navy-900 hover:underline" to={`/transactions/${l.transaction_id}`}>{l.transaction_title}</Link></td>
              <td className="num text-right">{formatValue(l.transaction_value, l.original_currency, l.value_unit)}</td><td className="pl-3 text-xs text-slate-500">{BASIS_LABELS[l.value_basis]}</td></tr>
          ))}</tbody></table>
        <p className="mt-3 text-xs text-slate-500">The ranking sorts raw numbers, so it is only reliable within one currency and unit. No currency conversion is applied.</p>
      </Card>
      <Card title="Disclosed value totals, kept separate by currency, unit and basis">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase text-slate-500"><tr><th>Currency</th><th>Unit</th><th>Basis</th><th>Deals</th><th className="text-right">Sum</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {data.disclosedValueGroups.map((g, i) => (
              <tr key={i}><td className="py-2">{g.original_currency ?? '—'}</td><td>{g.value_unit ?? '—'}</td><td>{BASIS_LABELS[g.value_basis]}</td><td className="num">{g.deals}</td><td className="num text-right">{new Intl.NumberFormat('en-IN').format(g.total)}</td></tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
