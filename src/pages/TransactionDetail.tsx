import { Link, useParams } from 'react-router-dom'
import { Card, ErrorBox, Loading, SectorTag, TrustBadge } from '../components/ui'
import { BASIS_LABELS, TRUST, TYPE_LABELS, formatDate, formatValue, useApi } from '../services/api'

interface Detail {
  transaction: Record<string, any>
  parties: { entity_name: string; slug: string; party_role: string; stake_percentage: number | null; description: string | null }[]
  sources: { headline: string; publisher: string; canonical_url: string; publication_date: string | null; source_role: string }[]
}

function Row({ k, v, money = false }: { k: string; v: React.ReactNode; money?: boolean }) {
  return <div className="flex justify-between gap-4 border-b border-rule py-2 text-sm last:border-0"><dt className="text-muted">{k}</dt><dd className={`text-right font-medium ${money ? 'num-mono money' : 'num text-ink'}`}>{v}</dd></div>
}

export default function TransactionDetail() {
  const { id } = useParams()
  const { data, error, loading } = useApi<Detail>(`/api/transactions/${id}`)
  if (loading && !data) return <Loading />
  if (error || !data) return <ErrorBox message={error ?? 'Deal not found. It may have been removed.'} />
  const t = data.transaction
  const trust = TRUST[t.trust_level] ?? TRUST.pending
  const caution = [
    t.date_inferred ? 'The announcement date was not stated. The article date is shown instead.' : '',
    t.value_conflict ? 'Sources disagree on a figure. Check each source below.' : '',
  ].filter(Boolean)
  const buyers = data.parties.filter(p => ['acquirer', 'investor', 'jv_partner'].includes(p.party_role))
  const targets = data.parties.filter(p => ['target', 'issuer'].includes(p.party_role))
  const sellers = data.parties.filter(p => p.party_role === 'seller')
  const PartyList = ({ list }: { list: Detail['parties'] }) => list.length
    ? <>{list.map((p, i) => <span key={i}>{i > 0 && ', '}<Link className="font-medium text-teal-deep hover:underline" to={`/companies/${p.slug}`}>{p.entity_name}</Link></span>)}</>
    : <span className="text-muted">Not named</span>

  // One entry per company involved, labelled by its role in this deal, with a profile blurb inline where
  // one exists -- so the reader doesn't have to leave the deal page to find out who a party is.
  const roleLabel = (r: string) => (['acquirer', 'investor', 'jv_partner'].includes(r) ? 'Buyer or investor'
    : ['target', 'issuer'].includes(r) ? 'Target' : 'Seller')
  const seen = new Set<string>()
  const companiesInvolved = data.parties.filter(p => {
    if (seen.has(p.slug)) return false
    seen.add(p.slug)
    return !!p.description
  })

  return (
    <div>
      <Link to="/transactions" className="text-sm text-teal-glow hover:underline">All deals</Link>
      <header className="mb-8 mt-4 max-w-4xl border-b border-white/15 pb-8">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-onnavy">
          <span>{TYPE_LABELS[t.transaction_type] ?? t.transaction_type}</span>
          {t.primary_sector && <span>· <SectorTag sector={t.primary_sector} /></span>}
          <span>· <span className="num">{formatDate(t.announcement_date)}</span></span>
        </div>
        <h1 className="display text-3xl font-semibold leading-[1.1] text-white md:text-5xl">{t.transaction_title}</h1>
      </header>

      <dl className="mb-6 grid gap-px overflow-hidden rounded-sm bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
        {[['Deal value', formatValue(t.transaction_value, t.original_currency, t.value_unit), t.transaction_value == null, true],
          ['Stake', t.stake_percentage != null ? `${t.stake_percentage}%` : 'Undisclosed', t.stake_percentage == null, false],
          ['Status', t.transaction_status === 'unknown' ? 'Not stated' : String(t.transaction_status).replace(/^./, (c: string) => c.toUpperCase()), false, false],
          ['Announced', formatDate(t.announcement_date), false, false]].map(([k, v, muted, money]) => (
          <div key={String(k)} className="bg-midnight-2 px-5 py-4">
            <dt className="text-xs text-onnavy">{k}</dt>
            <dd className={`num-mono display mt-1 text-2xl font-semibold ${muted ? 'text-onnavy/60' : money ? 'money-on-dark' : 'text-white'}`}>{v}</dd>
          </div>
        ))}
      </dl>
      <div className={`mb-6 flex flex-wrap items-center gap-3 rounded-sm border px-4 py-3 text-sm ${trust.tone === 'watch' ? 'border-amber/30 bg-amber-soft' : 'border-white/15 bg-midnight-2'}`}>
        <TrustBadge level={t.trust_level} full />
        <span className={trust.tone === 'watch' ? 'text-amber' : 'text-onnavy'}>{trust.text}</span>
      </div>
      {caution.length > 0 && (
        <ul className="mb-6 space-y-1 rounded-sm border border-amber/30 bg-amber-soft px-4 py-3 text-sm text-amber">
          {caution.map(c => <li key={c}>{c}</li>)}
        </ul>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card title="Terms">
          <dl>
            <Row k="Buyer or investor" v={<PartyList list={buyers} />} />
            <Row k="Target" v={<PartyList list={targets} />} />
            {sellers.length > 0 && <Row k="Seller" v={<PartyList list={sellers} />} />}
            <Row k="Deal value" v={formatValue(t.transaction_value, t.original_currency, t.value_unit)} money={t.transaction_value != null} />
            <Row k="Value basis" v={BASIS_LABELS[t.value_basis] ?? t.value_basis} />
            <Row k="Stake" v={t.stake_percentage != null ? `${t.stake_percentage}%` : 'Undisclosed'} />
            <Row k="Status" v={<span className="capitalize">{t.transaction_status}</span>} />
            <Row k="Announced" v={formatDate(t.announcement_date)} />
            {t.agreement_date && <Row k="Agreement signed" v={formatDate(t.agreement_date)} />}
            {t.completion_date && <Row k="Completed" v={formatDate(t.completion_date)} />}
            <Row k="Sources" v={t.corroboration_count} />
            <Row k="Record updated" v={formatDate(t.updated_at)} />
          </dl>
        </Card>
        <div className="space-y-5">
          <Card title="Summary">
            <p className="text-[15px] leading-relaxed">{t.transaction_summary ?? 'No summary available.'}</p>
            {t.strategic_rationale && <p className="mt-3 text-sm text-muted"><span className="font-medium text-ink">Reason given: </span>{t.strategic_rationale}</p>}
          </Card>
          {companiesInvolved.length > 0 && (
            <Card title="Companies involved">
              <div className="space-y-4">
                {companiesInvolved.map(p => (
                  <div key={p.slug} className="border-b border-rule pb-4 text-sm last:border-0 last:pb-0">
                    <div className="mb-1 flex flex-wrap items-baseline gap-2">
                      <Link className="font-medium text-teal-deep hover:underline" to={`/companies/${p.slug}`}>{p.entity_name}</Link>
                      <span className="text-xs uppercase tracking-wide text-muted">{roleLabel(p.party_role)}</span>
                    </div>
                    <p className="leading-relaxed text-muted">{p.description}</p>
                  </div>
                ))}
              </div>
            </Card>
          )}
          <Card title="Sources">
            <ul className="space-y-3 text-sm">
              {data.sources.map((s, i) => (
                <li key={i}>
                  <a className="font-medium text-teal-deep hover:underline" href={s.canonical_url} target="_blank" rel="noopener noreferrer">{s.headline}</a>
                  <div className="text-xs text-muted">{s.publisher} · {formatDate(s.publication_date)}</div>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-muted">Wrong or missing something? Open the source and compare. Records are written by software and can contain mistakes.</p>
          </Card>
        </div>
      </div>
    </div>
  )
}
