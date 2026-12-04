import { Env } from './http'

type Row = Record<string, any>

const NEEDS_BOTH = ['acquisition', 'minority_stake', 'merger', 'pe_investment', 'vc_funding', 'joint_venture',
  'licensing', 'strategic_partnership', 'divestment']

// Registrable site name: www.livemint.com -> livemint.com, x.co.in -> x.co.in
export function siteOf(url: string): string {
  let host = ''
  try { host = new URL(url).hostname.toLowerCase() } catch { return url }
  const parts = host.split('.')
  if (parts.length <= 2) return host
  const last = parts[parts.length - 1], second = parts[parts.length - 2]
  const takeThree = last.length === 2 && ['co', 'com', 'org', 'net', 'gov', 'ac', 'nic'].includes(second)
  return parts.slice(takeThree ? -3 : -2).join('.')
}

export interface Decision { publish: boolean; trust: string; reason: string }

// The single place that decides whether a deal may go public without a human.
// It reads facts from the database, not claims from the pipeline.
export async function decide(env: Env, txId: number): Promise<Decision> {
  if ((env.AUTO_PUBLISH || '').toLowerCase() === 'off') return { publish: false, trust: 'pending', reason: 'auto-publish switched off' }
  const t = await env.DB.prepare('SELECT * FROM transactions WHERE transaction_id = ?').bind(txId).first<Row>()
  if (!t) return { publish: false, trust: 'pending', reason: 'missing' }

  if (t.data_origin === 'csv_import') return { publish: true, trust: 'curated', reason: 'added by editor from a supplied source link' }
  if (t.data_origin !== 'pipeline') return { publish: false, trust: 'pending', reason: 'manual record' }

  if ((t.confidence_score ?? 0) < 0.8) return { publish: false, trust: 'pending', reason: 'confidence below 0.8' }
  if (t.value_conflict) return { publish: false, trust: 'pending', reason: 'sources disagree on a figure' }

  const roles = await env.DB.prepare('SELECT DISTINCT party_role FROM transaction_parties WHERE transaction_id = ?').bind(txId).all()
  const have = new Set((roles.results as Row[]).map(r => r.party_role))
  const hasTarget = have.has('target') || have.has('issuer')
  const hasBuyer = have.has('acquirer') || have.has('investor') || have.has('jv_partner')
  if (!hasTarget) return { publish: false, trust: 'pending', reason: 'no named target' }
  if (NEEDS_BOTH.includes(t.transaction_type) && !hasBuyer) return { publish: false, trust: 'pending', reason: 'no named buyer or investor' }

  const srcRows = await env.DB.prepare(
    `SELECT a.canonical_url, a.source_kind, a.permitted_text_excerpt
     FROM transaction_sources ts JOIN articles a ON a.article_id = ts.article_id WHERE ts.transaction_id = ?`,
  ).bind(txId).all()
  const list = srcRows.results as Row[]
  if (!list.length) return { publish: false, trust: 'pending', reason: 'no linked source' }
  const src = {
    n: list.length,
    // two feeds from one website are one publisher, so count distinct sites
    publishers: new Set(list.map(r => siteOf(String(r.canonical_url)))).size,
    filings: list.filter(r => r.source_kind === 'filing').length,
    longest_excerpt: Math.max(...list.map(r => String(r.permitted_text_excerpt || '').length)),
  }

  if (src.filings > 0) return { publish: true, trust: 'filing', reason: 'reported in an exchange or regulator filing' }
  if (src.publishers >= 2) return { publish: true, trust: 'corroborated', reason: `reported by ${src.publishers} separate publications` }

  if ((env.AUTO_PUBLISH_SINGLE_SOURCE || '').toLowerCase() !== 'off'
      && (t.confidence_score ?? 0) >= 0.9 && src.longest_excerpt >= 200 && !t.date_inferred) {
    return { publish: true, trust: 'single_source', reason: 'single publication with a full excerpt and a stated date' }
  }
  return { publish: false, trust: 'pending', reason: 'waiting for a second source' }
}

// Publishes a pending deal if it now passes. Never touches hidden or deleted records.
export async function maybePublish(env: Env, txId: number): Promise<boolean> {
  const t = await env.DB.prepare('SELECT publication_status FROM transactions WHERE transaction_id = ?').bind(txId).first<Row>()
  if (!t || t.publication_status !== 'pending_review') return false
  const d = await decide(env, txId)
  if (!d.publish) {
    await env.DB.prepare('UPDATE transactions SET auto_publish_reason = ? WHERE transaction_id = ?').bind(d.reason, txId).run()
    return false
  }
  await env.DB.prepare(
    `UPDATE transactions SET publication_status = 'published', trust_level = ?, auto_publish_reason = ?,
       published_at = datetime('now'), updated_at = datetime('now') WHERE transaction_id = ?`,
  ).bind(d.trust, d.reason, txId).run()
  return true
}
