import { Env, json, fail, isAuthorised } from '../../_lib/http'

// GET  -> list transactions waiting for review (with sources, so you can check the facts)
// POST -> { ids: [1,2], action: "publish" | "reject" }
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!isAuthorised(request, env)) return fail('Unauthorised', 401)
  const rows = await env.DB.prepare(
    `SELECT t.*, (SELECT GROUP_CONCAT(a.canonical_url, ' | ') FROM transaction_sources ts
        JOIN articles a ON a.article_id = ts.article_id WHERE ts.transaction_id = t.transaction_id) AS source_urls,
       (SELECT GROUP_CONCAT(e.entity_name || ' (' || tp.party_role || ')', '; ') FROM transaction_parties tp
        JOIN entities e ON e.entity_id = tp.entity_id WHERE tp.transaction_id = t.transaction_id) AS parties
     FROM transactions t WHERE t.publication_status = 'pending_review' ORDER BY t.announcement_date DESC LIMIT 200`).all()
  return json({ data: rows.results }, 200, { 'cache-control': 'no-store' })
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!isAuthorised(request, env)) return fail('Unauthorised', 401)
  let body: any
  try { body = await request.json() } catch { return fail('Invalid JSON', 400) }
  const ids: number[] = Array.isArray(body.ids) ? body.ids.filter((n: any) => Number.isInteger(n)).slice(0, 200) : []
  const status = body.action === 'publish' ? 'published' : body.action === 'reject' ? 'rejected' : null
  if (!ids.length || !status) return fail('Need ids[] and action publish|reject', 400)
  let changed = 0
  for (const id of ids) {
    const r = await env.DB.prepare(
      `UPDATE transactions SET publication_status = ?, last_verified_at = datetime('now'), updated_at = datetime('now')
       WHERE transaction_id = ? AND publication_status IN ('pending_review','published','rejected')`,
    ).bind(status, id).run()
    changed += r.meta.changes ?? 0
  }
  return json({ changed }, 200, { 'cache-control': 'no-store' })
}
