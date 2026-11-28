import { Link } from 'react-router-dom'
import { ExternalLink } from 'lucide-react'
import { TxRow, TYPE_LABELS, formatDate, formatValue } from '../services/api'

export default function TxTable({ rows }: { rows: TxRow[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
      <table className="w-full min-w-[820px] text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            {['Date', 'Transaction', 'Acquirer / investor', 'Target', 'Type', 'Sector', 'Value', 'Status', ''].map(h => (
              <th key={h} className="px-3 py-2 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map(r => (
            <tr key={r.transaction_id} className="hover:bg-slate-50">
              <td className="num whitespace-nowrap px-3 py-2 text-slate-600">{formatDate(r.announcement_date)}</td>
              <td className="px-3 py-2 font-medium text-navy-900">
                <Link className="hover:text-accent-dark hover:underline" to={`/transactions/${r.transaction_id}`}>{r.transaction_title}</Link>
              </td>
              <td className="px-3 py-2">{r.acquirers ?? '—'}</td>
              <td className="px-3 py-2">{r.targets ?? '—'}</td>
              <td className="whitespace-nowrap px-3 py-2">{TYPE_LABELS[r.transaction_type] ?? r.transaction_type}</td>
              <td className="px-3 py-2">{r.primary_sector ?? '—'}</td>
              <td className="num whitespace-nowrap px-3 py-2">{formatValue(r.transaction_value, r.original_currency, r.value_unit)}</td>
              <td className="px-3 py-2 capitalize">{r.transaction_status}</td>
              <td className="px-3 py-2">
                {r.source_url && <a href={r.source_url} target="_blank" rel="noopener noreferrer" aria-label="Source article"><ExternalLink className="h-4 w-4 text-slate-400 hover:text-accent-dark" /></a>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
