import { useEffect, useState } from 'react'

export interface TxRow {
  transaction_id: number
  transaction_title: string
  transaction_type: string
  announcement_date: string | null
  transaction_status: string
  primary_sector: string | null
  sub_sector: string | null
  transaction_value: number | null
  original_currency: string | null
  value_unit: string | null
  value_basis: string
  stake_percentage: number | null
  acquirers: string | null
  targets: string | null
  source_url: string | null
}

export const TYPE_LABELS: Record<string, string> = {
  acquisition: 'Acquisition', minority_stake: 'Minority stake', divestment: 'Divestment', merger: 'Merger',
  pe_investment: 'PE investment', vc_funding: 'VC funding', ipo: 'IPO', follow_on_offer: 'Follow-on offer',
  preferential_allotment: 'Preferential allotment', qip: 'QIP', joint_venture: 'Joint venture',
  licensing: 'Licensing', strategic_partnership: 'Strategic partnership', other: 'Other',
}
export const SECTORS = [
  'Pharmaceuticals', 'Hospitals and Healthcare Services', 'Diagnostics',
  'Medical Devices and Equipment', 'Biotechnology and Life Sciences', 'Healthcare Technology',
]
export const BASIS_LABELS: Record<string, string> = {
  enterprise_value: 'Enterprise value', equity_value: 'Equity value', investment_amount: 'Investment amount',
  consideration: 'Consideration', undetermined: 'Basis not stated',
}

// NULL is "Undisclosed", never 0. Original currency and unit are kept as reported.
export function formatValue(v: number | null, cur: string | null, unit: string | null): string {
  if (v === null || v === undefined) return 'Undisclosed'
  const n = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(v)
  return [cur, n, unit].filter(Boolean).join(' ')
}
export function formatDate(d: string | null | undefined): string {
  if (!d) return '—'
  const dt = new Date(d.length === 10 ? d + 'T00:00:00' : d)
  return Number.isNaN(dt.getTime()) ? d : dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export async function api<T>(path: string): Promise<T> {
  const r = await fetch(path)
  if (!r.ok) throw new Error(`Request failed (${r.status})`)
  return r.json() as Promise<T>
}

export function useApi<T>(path: string) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let live = true
    setLoading(true); setError(null)
    api<T>(path).then(d => live && setData(d)).catch(e => live && setError(e.message)).finally(() => live && setLoading(false))
    return () => { live = false }
  }, [path])
  return { data, error, loading }
}
