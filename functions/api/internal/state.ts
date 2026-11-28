import { Env, json, fail, isAuthorised } from '../../_lib/http'

// Lets the pipeline (which runs on ephemeral GitHub machines) know what is already stored.
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!isAuthorised(request, env)) return fail('Unauthorised', 401)
  const today = new Date().toISOString().slice(0, 10)
  try {
    const known = await env.DB.prepare(
      `SELECT canonical_url FROM articles WHERE processing_status IN ('processed','rejected')`).all()
    const pending = await env.DB.prepare(
      `SELECT headline, publisher, canonical_url, original_url, publication_date, permitted_text_excerpt, content_hash
       FROM articles WHERE processing_status IN ('pending','quota_wait','failed') ORDER BY publication_date DESC LIMIT 200`).all()
    const usage = await env.DB.prepare('SELECT value FROM ingestion_state WHERE key = ?').bind(`ai_calls_${today}`).first<{ value: string }>()
    return json({
      known_urls: (known.results as { canonical_url: string }[]).map(r => r.canonical_url),
      pending: pending.results,
      ai_calls_today: usage ? parseInt(usage.value, 10) || 0 : 0,
    }, 200, { 'cache-control': 'no-store' })
  } catch { return fail('Database error', 500) }
}
