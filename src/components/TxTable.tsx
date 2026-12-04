import { Link } from 'react-router-dom'
import { TxRow, TYPE_LABELS, formatDate, formatValue } from '../services/api'
import { TrustBadge } from './ui'

// A ledger: one row per deal. On a phone each row stacks into a small block.
export default function TxTable({ rows, freshAfter, compact = false }: { rows: TxRow[]; freshAfter?: number; compact?: boolean }) {
  if (compact) return (
    <ul className="divide-y divide-rule overflow-hidden rounded-md border border-rule bg-white">
      {rows.map(r => (
        <li key={r.transaction_id} className={freshAfter !== undefined && r.transaction_id > freshAfter ? 'fresh' : ''}>
          <Link to={`/transactions/${r.transaction_id}`} className="flex items-start justify-between gap-4 px-4 py-3 hover:bg-pine-soft/50">
            <div className="min-w-0">
              <div className="font-medium leading-snug text-ink">{r.transaction_title}</div>
              <div className="mt-0.5 text-xs text-muted"><span className="num">{formatDate(r.announcement_date)}</span> · {TYPE_LABELS[r.transaction_type] ?? r.transaction_type}{r.primary_sector ? ` · ${r.primary_sector}` : ''}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className={`num text-sm ${r.transaction_value == null ? 'text-muted' : 'font-medium text-ink'}`}>{formatValue(r.transaction_value, r.original_currency, r.value_unit)}</div>
              <div className="mt-1"><TrustBadge level={r.trust_level} /></div>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  )
  return (
    <div className="overflow-hidden rounded-md border border-rule bg-white">
      <div className="hidden grid-cols-[92px_1fr_150px_150px_130px] gap-4 border-b border-rule bg-paper px-4 py-2 text-xs font-medium text-muted md:grid">
        <div>Announced</div><div>Deal</div><div>Type</div><div className="text-right">Value</div><div>Sourcing</div>
      </div>
      <ul className="divide-y divide-rule">
        {rows.map(r => {
          const fresh = freshAfter !== undefined && r.transaction_id > freshAfter
          return (
            <li key={r.transaction_id} className={fresh ? 'fresh' : ''}>
              <Link to={`/transactions/${r.transaction_id}`}
                className="grid gap-x-4 gap-y-1 px-4 py-3 hover:bg-pine-soft/50 md:grid-cols-[92px_1fr_150px_150px_130px] md:items-center">
                <div className="num text-xs text-muted md:text-[13px]">{formatDate(r.announcement_date)}</div>
                <div>
                  <div className="font-medium leading-snug text-ink">{r.transaction_title}</div>
                  <div className="mt-0.5 text-xs text-muted">{r.primary_sector ?? 'Sector not stated'}{r.transaction_status && r.transaction_status !== 'unknown' ? ` · ${r.transaction_status}` : ''}</div>
                </div>
                <div className="text-sm text-ink">{TYPE_LABELS[r.transaction_type] ?? r.transaction_type}</div>
                <div className={`num text-sm md:text-right ${r.transaction_value == null ? 'text-muted' : 'font-medium text-ink'}`}>
                  {formatValue(r.transaction_value, r.original_currency, r.value_unit)}
                </div>
                <div><TrustBadge level={r.trust_level} /></div>
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
