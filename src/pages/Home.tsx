import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { Card, Empty, ErrorBox, Loading, Stat } from '../components/ui'
import { SimpleBar } from '../components/Charts'
import TxTable from '../components/TxTable'
import { TxRow, TYPE_LABELS, formatDate, formatValue, timeAgo, useApi, useLive } from '../services/api'

interface Analytics {
  totals: { total: number; with_value: number; pe_vc: number; last_update: string | null }
  monthly: { month: string; deals: number }[]
  sectors: { sector: string; deals: number }[]
  types: { transaction_type: string; deals: number }[]
  largest: { transaction_id: number; transaction_title: string; transaction_value: number; original_currency: string | null; value_unit: string | null }[]
}

export default function Home() {
  const a = useApi<Analytics>('/api/analytics')
  const latest = useApi<{ data: TxRow[] }>('/api/transactions?pageSize=10&sort=date&dir=desc')
  const { status, checkedAt } = useLive()
  const t = a.data?.totals
  const top = a.data?.largest?.[0]
  // Deals that appear after the page first loaded get a highlight.
  const baseline = useRef<number | undefined>(undefined)
  const rows = latest.data?.data ?? []
  if (baseline.current === undefined && rows.length) baseline.current = Math.max(...rows.map(r => r.transaction_id))

  return (
    <div className="space-y-12">
      <section className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
        <div>
          <h1 className="serif text-4xl font-semibold leading-[1.1] text-ink md:text-5xl">Indian healthcare deals, as they are announced.</h1>
          <p className="mt-4 max-w-md text-[15px] text-muted">
            Acquisitions, private equity and venture rounds, listings, joint ventures and licensing deals. Software reads public sources every hour,
            and every record says how well it is sourced.
          </p>
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5">
            <Stat label="Deals tracked" value={t ? String(t.total) : '—'} />
            <Stat label="With a disclosed value" value={t ? `${t.with_value}` : '—'} note={t ? `${t.total - t.with_value} undisclosed` : undefined} />
            <Stat label="PE and VC deals" value={t ? String(t.pe_vc) : '—'} />
            <Stat label="Largest disclosed" value={top ? formatValue(top.transaction_value, top.original_currency, top.value_unit) : '—'} />
          </dl>
        </div>

        <div>
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <h2 className="serif text-xl font-semibold">Latest deals</h2>
            <span className="text-xs text-muted" aria-live="polite">
              {checkedAt ? `Checked just now · pipeline ran ${timeAgo(status?.lastSuccessfulRun)}` : 'Checking…'}
            </span>
          </div>
          {latest.loading && !latest.data && <Loading />}
          {latest.error && <ErrorBox message={latest.error} />}
          {latest.data && (rows.length
            ? <TxTable compact rows={rows} freshAfter={baseline.current} />
            : <Empty message="No deals published yet. New deals appear here by themselves after the next pipeline run." />)}
          <div className="mt-3 text-right text-sm"><Link to="/transactions" className="font-medium text-pine-deep hover:underline">See all deals</Link></div>
        </div>
      </section>

      {a.error && <ErrorBox message={a.error} />}
      {a.loading && !a.data && <Loading />}
      {t && t.total > 0 && (
        <section className="grid gap-4 lg:grid-cols-3">
          <Card title="Deals per month" className="lg:col-span-2" aside={t.last_update ? `Updated ${formatDate(t.last_update)}` : undefined}>
            <SimpleBar data={a.data!.monthly} xKey="month" />
          </Card>
          <Card title="By type"><SimpleBar horizontal data={a.data!.types.map(x => ({ ...x, label: TYPE_LABELS[x.transaction_type] ?? x.transaction_type }))} xKey="label" /></Card>
          <Card title="By sector" className="lg:col-span-3"><SimpleBar horizontal height={250} data={a.data!.sectors} xKey="sector" /></Card>
        </section>
      )}
    </div>
  )
}
