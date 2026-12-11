import { createContext, useContext, useEffect, useRef, useState } from 'react'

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
  trust_level?: string
  corroboration_count?: number
  published_at?: string | null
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
// Each sector gets its own restrained hue, used consistently everywhere a sector appears
// (table rows, chart bars, company profiles) - colour carries real information here
// (which sector), it isn't decoration. Chosen to read on both white and navy surfaces.
export const SECTOR_COLORS: Record<string, string> = {
  'Pharmaceuticals': '#1d6f7a',
  'Hospitals and Healthcare Services': '#5a5fae',
  'Diagnostics': '#2f6fa8',
  'Medical Devices and Equipment': '#5b7083',
  'Biotechnology and Life Sciences': '#3f7d52',
  'Healthcare Technology': '#a84f72',
}
export const sectorColor = (sector?: string | null) => (sector && SECTOR_COLORS[sector]) || '#94a3b8'
export const BASIS_LABELS: Record<string, string> = {
  enterprise_value: 'Enterprise value', equity_value: 'Equity value', investment_amount: 'Investment amount',
  consideration: 'Consideration', undetermined: 'Basis not stated',
}

// How much a reader can lean on a record. Set by the publishing rules on the server, never by the browser.
export const TRUST: Record<string, { label: string; short: string; tone: 'strong' | 'good' | 'watch' | 'plain'; text: string }> = {
  verified: { label: 'Checked by editor', short: 'Editor checked', tone: 'strong', text: 'An editor confirmed this record against its source.' },
  curated: { label: 'Hand-entered', short: 'Hand-entered', tone: 'strong', text: 'Entered by the editor from a source they supplied.' },
  filing: { label: 'Exchange or regulator filing', short: 'Official filing', tone: 'strong', text: 'At least one source is an official exchange or regulator notice.' },
  corroborated: { label: 'Reported by 2+ publications', short: '2+ publications', tone: 'good', text: 'Two or more separate publications report this deal.' },
  single_source: { label: 'One publication so far', short: 'One source', tone: 'watch', text: 'Published automatically from one detailed article. Treat figures with care until a second source appears.' },
  pending: { label: 'Not yet published', short: 'Pending', tone: 'plain', text: '' },
}

// NULL is "Undisclosed", never 0. Original currency and unit are kept as reported.
export function formatValue(v: number | null, cur: string | null, unit: string | null): string {
  if (v === null || v === undefined) return 'Undisclosed'
  const n = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(v)
  return [cur, n, unit].filter(Boolean).join(' ')
}
export function formatDate(d: string | null | undefined): string {
  if (!d) return '—'
  const dt = new Date(d.length === 10 ? d + 'T00:00:00' : d.replace(' ', 'T') + (d.includes('Z') || d.includes('+') ? '' : 'Z'))
  return Number.isNaN(dt.getTime()) ? d : dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}
export function timeAgo(d: string | null | undefined): string {
  if (!d) return 'not yet'
  const t = new Date(d.includes('T') ? d : d.replace(' ', 'T') + 'Z').getTime()
  if (Number.isNaN(t)) return 'not yet'
  const m = Math.max(0, Math.round((Date.now() - t) / 60000))
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 48) return `${h} hr ago`
  return `${Math.round(h / 24)} days ago`
}

export async function api<T>(path: string): Promise<T> {
  const r = await fetch(path)
  if (!r.ok) throw new Error(`Request failed (${r.status})`)
  return r.json() as Promise<T>
}

// ---- live refresh: the layout polls /api/status once a minute and bumps `tick` when something changed ----
export interface Status { lastSuccessfulRun: string | null; publishedTransactions: number; latestUpdate: string | null; latestId: number | null }
export const LiveContext = createContext<{ status: Status | null; tick: number; checkedAt: number | null }>({ status: null, tick: 0, checkedAt: null })
export const useLive = () => useContext(LiveContext)

export function useLivePoll(everyMs = 60_000) {
  const [status, setStatus] = useState<Status | null>(null)
  const [tick, setTick] = useState(0)
  const [checkedAt, setCheckedAt] = useState<number | null>(null)
  const last = useRef('')
  useEffect(() => {
    let stop = false
    const check = async () => {
      try {
        const r = await fetch('/api/status', { cache: 'no-store' })
        if (!r.ok) return
        const s = (await r.json()) as Status
        if (stop) return
        const sig = `${s.publishedTransactions}|${s.latestId}|${s.latestUpdate}`
        if (last.current && last.current !== sig) setTick(t => t + 1)
        last.current = sig
        setStatus(s); setCheckedAt(Date.now())
      } catch { /* keep the old status; the next poll tries again */ }
    }
    check()
    const id = setInterval(() => { if (document.visibilityState === 'visible') check() }, everyMs)
    const onVis = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', onVis)
    return () => { stop = true; clearInterval(id); document.removeEventListener('visibilitychange', onVis) }
  }, [everyMs])
  return { status, tick, checkedAt }
}

export function useApi<T>(path: string) {
  const { tick } = useLive()
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const prevPath = useRef(path)
  useEffect(() => {
    let live = true
    if (prevPath.current !== path) { prevPath.current = path; setData(null) }   // new query: show loading
    setError(null)
    if (!data) setLoading(true)                                                   // refresh after a tick: keep the old data on screen
    api<T>(path).then(d => live && setData(d)).catch(e => live && setError(e.message)).finally(() => live && setLoading(false))
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, tick])
  return { data, error, loading }
}
