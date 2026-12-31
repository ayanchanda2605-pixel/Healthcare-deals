import { Env, json, fail, isAuthorised } from '../../_lib/http'

const str = (v: any, max = 2000): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

// Lets the enrichment script find companies with no overview yet, and write back what it found.
// GET: up to `limit` companies (entity_type='company') that appear in a published deal and have no description.
// Each entity comes with its own published deal titles/summaries, so the writer never has to invent context.
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!isAuthorised(request, env)) return fail('Unauthorised', 401)
  const limit = Math.min(50, Math.max(1, parseInt(new URL(request.url).searchParams.get('limit') || '15', 10) || 15))
  try {
    const rows = await env.DB.prepare(
      `SELECT e.entity_id, e.entity_name, e.primary_sector, e.headquarters, e.country,
         (SELECT GROUP_CONCAT(t.transaction_title || ' -- ' || COALESCE(t.transaction_summary, ''), ' | ')
            FROM transaction_parties tp JOIN transactions t ON t.transaction_id = tp.transaction_id
            WHERE tp.entity_id = e.entity_id AND t.publication_status = 'published') AS deal_context
       FROM entities e
       WHERE e.entity_type = 'company' AND (e.description IS NULL OR e.description = '')
         AND EXISTS (SELECT 1 FROM transaction_parties tp JOIN transactions t ON t.transaction_id = tp.transaction_id
                     WHERE tp.entity_id = e.entity_id AND t.publication_status = 'published')
       ORDER BY e.entity_id LIMIT ?`,
    ).bind(limit).all()
    return json({ data: rows.results }, 200, { 'cache-control': 'no-store' })
  } catch { return fail('Database error', 500) }
}

// POST { entity_id, description }. Never overwrites a description that already exists or was hand-edited,
// so a human correction made in the database is permanent until that entity's description is cleared again.
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!isAuthorised(request, env)) return fail('Unauthorised', 401)
  let body: Record<string, any>
  try { body = await request.json() } catch { return fail('Invalid JSON', 400) }
  const entityId = Number(body.entity_id)
  const description = str(body.description, 600)
  if (!Number.isFinite(entityId) || !description) return fail('entity_id and description are required', 400)
  try {
    const r = await env.DB.prepare(
      `UPDATE entities SET description = ?, updated_at = datetime('now')
       WHERE entity_id = ? AND (description IS NULL OR description = '')`,
    ).bind(description, entityId).run()
    return json({ updated: (r.meta.changes ?? 0) > 0 }, 200, { 'cache-control': 'no-store' })
  } catch { return fail('Database error', 500) }
}
