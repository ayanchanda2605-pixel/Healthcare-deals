import { Link } from 'react-router-dom'
import { TxRow, TYPE_LABELS, formatDate, formatValue } from '../services/api'
import { SectorTag, TrustBadge } from './ui'

const COLS = 'lg:grid-cols-[84px_minmax(0,1.3fr)_minmax(0,1.3fr)_112px_minmax(0,1fr)_132px_118px]'

// Dense ledger. Desktop: one aligned row per deal. Phone: each deal stacks into a block.
export default function TxTable({ rows, freshAfter, limit }: { rows: TxRow[]; freshAfter?: number; limit?: number }) {
  const list = limit ? rows.slice(0, limit) : rows
  return (
    <div className="lift overflow-hidden rounded-sm bg-white text-ink">
      <div className={`hidden gap-4 border-b border-rule bg-paper px-4 py-2.5 text-xs font-medium text-muted lg:grid ${COLS}`}>
        <div>Announced</div><div>Buyer or investor</div><div>Target</div><div>Type</div><div>Sector</div><div className="text-right">Value</div><div>Status</div>
      </div>
      <ul className="divide-y divide-rule">
        {list.map(r => {
          const fresh = freshAfter !== undefined && r.transaction_id > freshAfter
          const disclosed = r.transaction_value != null
          return (
            <li key={r.transaction_id} className={fresh ? 'fresh' : ''}>
              <Link to={`/transactions/${r.transaction_id}`}
                className={`group relative grid gap-x-4 gap-y-1 px-4 py-3.5 transition-colors hover:bg-teal-soft/40 lg:items-center ${COLS}`}>
                <span className="absolute inset-y-0 left-0 w-0.5 origin-center scale-y-0 bg-teal transition-transform duration-200 group-hover:scale-y-100" aria-hidden="true" />
                <div className="num text-[13px] text-muted">{formatDate(r.announcement_date)}</div>
                <div className="text-sm text-ink"><span className="mr-1.5 text-xs text-muted lg:hidden">Buyer</span>{r.acquirers ?? <span className="text-muted">Not named</span>}</div>
                <div className="text-[15px] font-medium text-midnight"><span className="mr-1.5 text-xs font-normal text-muted lg:hidden">Target</span>{r.targets ?? <span className="font-normal text-muted">Not named</span>}</div>
                <div className="text-sm text-ink">{TYPE_LABELS[r.transaction_type] ?? r.transaction_type}</div>
                <div className="text-sm text-muted"><SectorTag sector={r.primary_sector} /></div>
                <div className={`num-mono text-sm lg:text-right ${disclosed ? 'money font-semibold' : 'text-muted'}`}>
                  {disclosed ? formatValue(r.transaction_value, r.original_currency, r.value_unit) : <span className="font-sans italic">Undisclosed</span>}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-xs capitalize text-muted lg:w-full">{r.transaction_status === 'unknown' ? 'Status unknown' : r.transaction_status}</span>
                  <TrustBadge level={r.trust_level} />
                </div>
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
