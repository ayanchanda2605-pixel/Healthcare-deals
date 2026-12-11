import { ReactNode } from 'react'
import { TRUST, sectorColor } from '../services/api'

// A small colour-coded dot plus the sector name, used everywhere a sector is shown.
// The colour is the same for a given sector across every page - a reader can learn
// "teal = Pharmaceuticals" once and recognise it in a table, a chart, or a profile.
export function SectorTag({ sector, className = '' }: { sector?: string | null; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: sectorColor(sector) }} aria-hidden="true" />
      {sector ?? 'Sector not stated'}
    </span>
  )
}

export function Card({ title, children, className = '', aside }: { title?: string; children: ReactNode; className?: string; aside?: ReactNode }) {
  return (
    <section className={`lift rounded-sm bg-white text-ink ${className}`}>
      {title && (
        <div className="flex items-baseline justify-between gap-3 border-b border-rule px-5 py-3">
          <h3 className="display text-[17px] font-semibold text-ink">{title}</h3>
          {aside && <div className="text-xs text-muted">{aside}</div>}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  )
}

export function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="border-l-2 border-teal pl-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="num display mt-0.5 text-2xl font-semibold text-ink">{value}</div>
      {note && <div className="mt-0.5 text-xs text-muted">{note}</div>}
    </div>
  )
}

export function Empty({ message }: { message: string }) {
  return <div className="rounded-sm border border-dashed border-rule bg-white px-6 py-10 text-center text-sm text-muted">{message}</div>
}
export function Loading() {
  return <div className="py-10 text-center text-sm text-muted" role="status">Loading…</div>
}
export function ErrorBox({ message }: { message: string }) {
  return <div className="rounded-sm border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">Could not load data: {message}. Reload the page. If it keeps failing, the data service is down.</div>
}
export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-8 max-w-3xl">
      <h1 className="display text-4xl font-semibold leading-[1.08] text-white md:text-5xl">{title}</h1>
      {subtitle && <p className="mt-3 max-w-2xl text-[15px] text-onnavy">{subtitle}</p>}
    </div>
  )
}
export function Badge({ children }: { children: ReactNode }) {
  return <span className="inline-block rounded-sm bg-mist px-2 py-0.5 text-xs font-medium text-midnight-3">{children}</span>
}

const TONE = {
  strong: 'bg-teal-soft text-teal-deep',
  good: 'bg-mist text-midnight-3',
  watch: 'bg-amber-soft text-amber',
  plain: 'bg-mist text-muted',
} as const

export function TrustBadge({ level, full = false }: { level?: string; full?: boolean }) {
  const t = TRUST[level ?? 'pending'] ?? TRUST.pending
  return <span title={t.text} className={`inline-block whitespace-nowrap rounded-sm px-2 py-0.5 text-xs font-medium ${TONE[t.tone]}`}>{full ? t.label : t.short}</span>
}

export const inputCls = 'w-full rounded-sm border border-rule bg-white px-3 py-2 text-sm text-ink placeholder:text-muted/70 transition-colors focus:border-teal focus:outline-none'
export const btnCls = 'rounded-sm border border-rule bg-white px-3 py-1.5 text-sm font-medium text-ink transition-colors hover:border-teal hover:text-teal-deep disabled:opacity-40 disabled:hover:border-rule disabled:hover:text-ink'
export const btnPrimary = 'rounded-sm bg-midnight px-3.5 py-1.5 text-sm font-medium text-white transition-colors hover:bg-teal-deep disabled:opacity-40'
