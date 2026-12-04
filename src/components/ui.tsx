import { ReactNode } from 'react'
import { TRUST } from '../services/api'

export function Card({ title, children, className = '', aside }: { title?: string; children: ReactNode; className?: string; aside?: ReactNode }) {
  return (
    <section className={`rounded-md border border-rule bg-white ${className}`}>
      {title && (
        <div className="flex items-baseline justify-between gap-3 border-b border-rule px-5 py-3">
          <h3 className="serif text-[17px] font-semibold text-ink">{title}</h3>
          {aside && <div className="text-xs text-muted">{aside}</div>}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  )
}

export function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="border-l-2 border-pine pl-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="num serif mt-0.5 text-2xl font-semibold text-ink">{value}</div>
      {note && <div className="mt-0.5 text-xs text-muted">{note}</div>}
    </div>
  )
}

export function Empty({ message }: { message: string }) {
  return <div className="rounded-md border border-dashed border-rule bg-white px-6 py-10 text-center text-sm text-muted">{message}</div>
}
export function Loading() {
  return <div className="py-10 text-center text-sm text-muted" role="status">Loading…</div>
}
export function ErrorBox({ message }: { message: string }) {
  return <div className="rounded-md border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">Could not load data: {message}. Reload the page. If it keeps failing, the data service is down.</div>
}
export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-6 max-w-3xl">
      <h1 className="serif text-3xl font-semibold leading-tight text-ink md:text-[34px]">{title}</h1>
      {subtitle && <p className="mt-2 text-[15px] text-muted">{subtitle}</p>}
    </div>
  )
}
export function Badge({ children }: { children: ReactNode }) {
  return <span className="inline-block rounded-sm bg-navy-soft px-2 py-0.5 text-xs font-medium text-navy">{children}</span>
}

const TONE = {
  strong: 'bg-pine-soft text-pine-deep',
  good: 'bg-navy-soft text-navy',
  watch: 'bg-signal-soft text-signal',
  plain: 'bg-slate-100 text-muted',
} as const

export function TrustBadge({ level, full = false }: { level?: string; full?: boolean }) {
  const t = TRUST[level ?? 'pending'] ?? TRUST.pending
  return <span title={t.text} className={`inline-block whitespace-nowrap rounded-sm px-2 py-0.5 text-xs font-medium ${TONE[t.tone]}`}>{full ? t.label : t.short}</span>
}

export const inputCls = 'w-full rounded-md border border-rule bg-white px-3 py-2 text-sm text-ink placeholder:text-muted/70 focus:border-pine focus:outline-none'
export const btnCls = 'rounded-md border border-rule bg-white px-3 py-1.5 text-sm font-medium text-ink hover:border-pine hover:text-pine-deep disabled:opacity-40 disabled:hover:border-rule disabled:hover:text-ink'
export const btnPrimary = 'rounded-md bg-pine px-3 py-1.5 text-sm font-medium text-white hover:bg-pine-deep disabled:opacity-40'
