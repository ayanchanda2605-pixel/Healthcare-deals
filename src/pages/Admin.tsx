import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Empty, PageHeader, TrustBadge, btnCls, btnPrimary, inputCls } from '../components/ui'
import { TYPE_LABELS, formatDate, formatValue } from '../services/api'

interface Row {
  transaction_id: number; transaction_title: string; transaction_type: string; announcement_date: string | null
  transaction_status: string; transaction_value: number | null; original_currency: string | null; value_unit: string | null
  publication_status: string; trust_level: string; auto_publish_reason: string | null; review_notes: string | null
  date_inferred: number; value_conflict: number; transaction_summary: string | null; confidence_score: number | null
  parties: string | null; sources: string | null; primary_sector: string | null; stake_percentage: number | null
}
type Tab = 'published' | 'pending_review' | 'rejected'
const TABS: [Tab, string][] = [['published', 'Live'], ['pending_review', 'Waiting'], ['rejected', 'Hidden']]
const KEY = 'ihdi_admin_secret'
const read = () => { try { return sessionStorage.getItem(KEY) ?? '' } catch { return '' } }

export default function Admin() {
  const [secret, setSecret] = useState(read())
  const [draft, setDraft] = useState('')
  const [tab, setTab] = useState<Tab>('published')
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const [edit, setEdit] = useState<Record<string, string>>({})

  const headers = { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }
  const load = useCallback(async () => {
    if (!secret) return
    setBusy(true)
    try {
      const r = await fetch(`/api/internal/admin?status=${tab}&q=${encodeURIComponent(q)}`, { headers: { authorization: `Bearer ${secret}` }, cache: 'no-store' })
      if (r.status === 401) { setMsg('Wrong secret.'); try { sessionStorage.removeItem(KEY) } catch { /* ignore */ } setSecret(''); return }
      if (!r.ok) throw new Error(String(r.status))
      const d = await r.json()
      setRows(d.data); setCounts(Object.fromEntries(d.counts.map((c: any) => [c.s, c.n]))); setMsg('')
    } catch (e: any) { setMsg(`Could not load (${e.message}).`) } finally { setBusy(false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secret, tab, q])
  useEffect(() => { const id = setTimeout(load, q ? 300 : 0); return () => clearTimeout(id) }, [load, q])

  async function act(action: string, id: number, extra: Record<string, unknown> = {}) {
    setBusy(true)
    try {
      const r = await fetch('/api/internal/admin', { method: 'POST', headers, body: JSON.stringify({ action, ids: [id], ...extra }) })
      if (!r.ok) throw new Error(String(r.status))
      setMsg({ hide: 'Hidden. It is off the public site.', publish: 'Published.', delete: 'Deleted for good. It will not come back.', update: 'Saved.' }[action] ?? 'Done.')
      setOpen(null); await load()
    } catch (e: any) { setMsg(`Action failed (${e.message}).`) } finally { setBusy(false) }
  }

  if (!secret) return (
    <div className="max-w-md">
      <PageHeader title="Editor" subtitle="Enter your ingest secret to manage deals. It stays in this browser tab only." />
      <form onSubmit={e => { e.preventDefault(); try { sessionStorage.setItem(KEY, draft) } catch { /* ignore */ } setSecret(draft); setDraft('') }} className="space-y-3">
        <input className={inputCls} type="password" autoComplete="off" aria-label="Secret" placeholder="Secret" value={draft} onChange={e => setDraft(e.target.value)} />
        <button className={btnPrimary} disabled={draft.length < 16}>Sign in</button>
        {msg && <p className="text-sm text-danger">{msg}</p>}
      </form>
    </div>
  )

  const field = (k: string, fallback: unknown) => edit[k] ?? (fallback == null ? '' : String(fallback))
  const saveEdit = (r: Row) => {
    const fields: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(edit)) {
      fields[k] = ['transaction_value', 'stake_percentage'].includes(k) ? (v === '' ? null : Number(v)) : v
    }
    if (Object.keys(fields).length) act('update', r.transaction_id, { fields }); else setOpen(null)
  }

  return (
    <div>
      <PageHeader title="Editor" subtitle="Hide, publish, edit or delete deals. Hiding is reversible. Deleting is permanent and stops the same deal from being added again." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {TABS.map(([k, label]) => (
          <button key={k} onClick={() => { setTab(k); setOpen(null) }} aria-pressed={tab === k}
            className={`rounded-md border px-3 py-1.5 text-sm ${tab === k ? 'border-pine bg-pine-soft font-medium text-pine-deep' : 'border-rule bg-white text-ink'}`}>
            {label} <span className="num text-muted">{counts[k] ?? 0}</span>
          </button>
        ))}
        <input className={inputCls + ' max-w-xs'} placeholder="Search" aria-label="Search" value={q} onChange={e => setQ(e.target.value)} />
        <button className={btnCls} onClick={() => { try { sessionStorage.removeItem(KEY) } catch { /* ignore */ } setSecret('') }}>Sign out</button>
      </div>
      <p className="mb-3 min-h-5 text-sm text-pine-deep" role="status">{msg}</p>
      {!rows.length && !busy && <Empty message={tab === 'pending_review' ? 'Nothing is waiting. Deals that fail the auto-publish rules show up here.' : 'No deals here.'} />}
      <ul className="space-y-3">
        {rows.map(r => (
          <li key={r.transaction_id} className="rounded-md border border-rule bg-white">
            <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span className="num">{formatDate(r.announcement_date)}</span><span>{TYPE_LABELS[r.transaction_type] ?? r.transaction_type}</span>
                  <TrustBadge level={r.trust_level} />
                  {r.date_inferred ? <span className="text-signal">date guessed</span> : null}
                  {r.value_conflict ? <span className="text-signal">sources disagree</span> : null}
                  {r.confidence_score != null && <span className="num">confidence {Math.round(r.confidence_score * 100)}%</span>}
                </div>
                <div className="mt-1 font-medium text-ink">{r.publication_status === 'published' ? <Link className="hover:text-pine-deep hover:underline" to={`/transactions/${r.transaction_id}`}>{r.transaction_title}</Link> : r.transaction_title}</div>
                <div className="mt-0.5 text-xs text-muted">{formatValue(r.transaction_value, r.original_currency, r.value_unit)}</div>
                {tab === 'pending_review' && r.auto_publish_reason && <div className="mt-1 text-xs text-signal">Held because: {r.auto_publish_reason}</div>}
              </div>
              <div className="flex flex-wrap gap-2">
                {r.publication_status !== 'published' && <button className={btnPrimary} disabled={busy} onClick={() => act('publish', r.transaction_id)}>Publish</button>}
                {r.publication_status === 'published' && <button className={btnCls} disabled={busy} onClick={() => act('hide', r.transaction_id)}>Hide</button>}
                <button className={btnCls} onClick={() => { setOpen(open === r.transaction_id ? null : r.transaction_id); setEdit({}) }}>{open === r.transaction_id ? 'Close' : 'Details'}</button>
                <button className={btnCls + ' !text-danger hover:!border-danger'} disabled={busy}
                  onClick={() => { if (window.confirm(`Delete permanently?\n\n${r.transaction_title}\n\nThe pipeline will not add this deal again.`)) act('delete', r.transaction_id, { reason: 'deleted by editor' }) }}>Delete</button>
              </div>
            </div>
            {open === r.transaction_id && (
              <div className="grid gap-4 border-t border-rule px-4 py-4 text-sm lg:grid-cols-2">
                <div className="space-y-2">
                  <label className="block"><span className="text-xs text-muted">Title</span><input className={inputCls} value={field('transaction_title', r.transaction_title)} onChange={e => setEdit({ ...edit, transaction_title: e.target.value })} /></label>
                  <label className="block"><span className="text-xs text-muted">Summary</span><textarea rows={4} className={inputCls} value={field('transaction_summary', r.transaction_summary)} onChange={e => setEdit({ ...edit, transaction_summary: e.target.value })} /></label>
                  <div className="grid grid-cols-3 gap-2">
                    <label className="block"><span className="text-xs text-muted">Value</span><input className={inputCls} inputMode="decimal" value={field('transaction_value', r.transaction_value)} onChange={e => setEdit({ ...edit, transaction_value: e.target.value })} /></label>
                    <label className="block"><span className="text-xs text-muted">Currency</span><input className={inputCls} value={field('original_currency', r.original_currency)} onChange={e => setEdit({ ...edit, original_currency: e.target.value })} /></label>
                    <label className="block"><span className="text-xs text-muted">Unit</span><input className={inputCls} value={field('value_unit', r.value_unit)} onChange={e => setEdit({ ...edit, value_unit: e.target.value })} /></label>
                  </div>
                  <label className="block"><span className="text-xs text-muted">Announced (YYYY-MM-DD)</span><input className={inputCls} value={field('announcement_date', r.announcement_date)} onChange={e => setEdit({ ...edit, announcement_date: e.target.value })} /></label>
                  <button className={btnPrimary} disabled={busy} onClick={() => saveEdit(r)}>Save changes</button>
                </div>
                <div className="space-y-3">
                  <div><div className="text-xs text-muted">Parties</div><div>{r.parties ?? 'None recorded'}</div></div>
                  {r.review_notes && <div><div className="text-xs text-muted">Checks raised by software</div><div className="text-signal">{r.review_notes}</div></div>}
                  <div><div className="text-xs text-muted">Sources</div>
                    <ul className="space-y-1">{(r.sources ?? '').split(' ## ').filter(Boolean).map((s, i) => { const [pub, url] = s.split('|'); return <li key={i}><a className="text-pine-deep hover:underline" href={url} target="_blank" rel="noopener noreferrer">{pub}: {url}</a></li> })}</ul></div>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
