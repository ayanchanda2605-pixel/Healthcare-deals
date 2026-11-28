import { Link } from 'react-router-dom'
import { Card, Empty, ErrorBox, Loading, Stat } from '../components/ui'
import { SimpleBar } from '../components/Charts'
import TxTable from '../components/TxTable'
import { TxRow, TYPE_LABELS, formatDate, formatValue, useApi } from '../services/api'

interface Analytics {
  totals: { total: number; with_value: number; pe_vc: number; last_update: string | null }
  monthly: { month: string; deals: number }[]
  sectors: { sector: string; deals: number }[]
  types: { transaction_type: string; deals: number }[]
  largest: { transaction_id: number; transaction_title: string; transaction_value: number; original_currency: string | null; value_unit: string | null }[]
}

export default function Home() {
  const a = useApi<Analytics>('/api/analytics')
  const latest = useApi<{ data: TxRow[] }>('/api/transactions?pageSize=8')
  const t = a.data?.totals
  const top = a.data?.largest?.[0]

  return (
    <div className="space-y-8">
      <section className="rounded-xl bg-navy-900 px-6 py-10 text-white">
        <h1 className="max-w-3xl text-3xl font-semibold leading-tight md:text-4xl">Indian Healthcare Deal Flow. One Platform.</h1>
        <p className="mt-3 max-w-2xl text-slate-300">
          Track mergers, acquisitions, private capital, fundraising and strategic transactions across India's healthcare ecosystem.
        </p>
        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-5">
          <Stat label="Transactions tracked" value={t ? String(t.total) : '—'} />
          <Stat label="With disclosed value" value={t ? `${t.with_value} of ${t.total}` : '—'} note="Others are undisclosed" />
          <Stat label="PE / VC transactions" value={t ? String(t.pe_vc) : '—'} />
          <Stat label="Largest disclosed" value={top ? formatValue(top.transaction_value, top.original_currency, top.value_unit) : '—'} />
          <Stat label="Latest update" value={t?.last_update ? formatDate(t.last_update) : '—'} />
        </div>
      </section>

      {a.loading && <Loading />}
      {a.error && <ErrorBox message={a.error} />}
      {t && t.total === 0 && <Empty message="No published transactions yet. Records appear here after they pass review." />}

      {t && t.total > 0 && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title="Monthly transaction activity" className="lg:col-span-2"><SimpleBar data={a.data!.monthly} xKey="month" /></Card>
          <Card title="Transaction types">
            <SimpleBar horizontal data={a.data!.types.map(x => ({ ...x, label: TYPE_LABELS[x.transaction_type] ?? x.transaction_type }))} xKey="label" />
          </Card>
          <Card title="Sector distribution" className="lg:col-span-3"><SimpleBar horizontal height={260} data={a.data!.sectors} xKey="sector" /></Card>
        </div>
      )}

      <section>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-lg font-semibold text-navy-900">Latest transactions</h2>
          <Link to="/transactions" className="text-sm text-accent-dark hover:underline">View all →</Link>
        </div>
        {latest.loading ? <Loading /> : latest.data && latest.data.data.length > 0
          ? <TxTable rows={latest.data.data} />
          : <Empty message="No transactions to show yet." />}
      </section>
    </div>
  )
}
