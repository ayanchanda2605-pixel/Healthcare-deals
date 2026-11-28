import { ReactNode } from 'react'

export function Card({ title, children, className = '' }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-slate-200 bg-white shadow-sm ${className}`}>
      {title && <h3 className="border-b border-slate-100 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>}
      <div className="p-4">{children}</div>
    </section>
  )
}

export function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg border border-navy-700 bg-navy-800 px-4 py-3">
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</div>
      <div className="num mt-1 text-xl font-semibold text-white">{value}</div>
      {note && <div className="mt-0.5 text-xs text-slate-400">{note}</div>}
    </div>
  )
}

export function Empty({ message }: { message: string }) {
  return <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-500">{message}</div>
}

export function Loading() {
  return <div className="py-10 text-center text-sm text-slate-500">Loading…</div>
}

export function ErrorBox({ message }: { message: string }) {
  return <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">Could not load data: {message}</div>
}

export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold text-navy-900">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
    </div>
  )
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="inline-block rounded bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800">{children}</span>
}
