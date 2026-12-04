import { Env, json, fail, isAuthorised } from '../../_lib/http'

// Lets the pipeline (which runs on ephemeral GitHub machines) know what is already stored.
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!isAuthorised(request, env)) return fail('Unauthorised', 401)
  const today = new Date().toISOString().slice(0, 10)
  try {
    const known = await env.DB.prepare(
      `SELECT canonical_url FROM articles WHERE processing_status IN ('processed','rejected')
         AND collection_timestamp >= datetime('now','-30 days')`).all()
    const pending = await env.DB.prepare(
      `SELECT headline, publisher, canonical_url, original_url, publication_date, permitted_text_excerpt, content_hash, source_kind
       FROM articles WHERE processing_status IN ('pending','quota_wait','failed') ORDER BY publication_date DESC LIMIT 200`).all()
    const recent = await env.DB.prepare(
      `SELECT t.dedup_key, t.transaction_type, t.announcement_date, 0 AS deleted,
         (SELECT GROUP_CONCAT(e.entity_name, '||') FROM transaction_parties tp JOIN entities e ON e.entity_id = tp.entity_id
            WHERE tp.transaction_id = t.transaction_id AND tp.party_role IN ('acquirer','investor','jv_partner')) AS acquirers,
         (SELECT GROUP_CONCAT(e.entity_name, '||') FROM transaction_parties tp JOIN entities e ON e.entity_id = tp.entity_id
            WHERE tp.transaction_id = t.transaction_id AND tp.party_role IN ('target','issuer')) AS targets
       FROM transactions t WHERE t.created_at >= datetime('now','-150 days')
       UNION ALL
       SELECT dedup_key, transaction_type, announcement_date, 1 AS deleted, acquirers, targets
       FROM deleted_transactions LIMIT 800`).all()
    const usage = await env.DB.prepare('SELECT value FROM ingestion_state WHERE key = ?').bind(`ai_calls_${today}`).first<{ value: string }>()
    return json({
      known_urls: (known.results as { canonical_url: string }[]).map(r => r.canonical_url),
      pending: pending.results,
      recent_transactions: recent.results,
      ai_calls_today: usage ? parseInt(usage.value, 10) || 0 : 0,
    }, 200, { 'cache-control': 'no-store' })
  } catch { return fail('Database error', 500) }
}
