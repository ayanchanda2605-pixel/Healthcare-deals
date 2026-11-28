import { Env, json, fail } from '../../_lib/http'

export const onRequestGet: PagesFunction<Env> = async ({ params, env }) => {
  const id = Number(params.id)
  if (!Number.isInteger(id) || id < 1) return fail('Invalid id', 400)
  try {
    const t = await env.DB.prepare(
      `SELECT * FROM transactions WHERE transaction_id = ? AND publication_status = 'published'`,
    ).bind(id).first()
    if (!t) return fail('Not found', 404)
    const parties = await env.DB.prepare(
      `SELECT e.entity_name, e.slug, e.entity_type, tp.party_role, tp.stake_percentage, tp.investment_amount
       FROM transaction_parties tp JOIN entities e ON e.entity_id = tp.entity_id WHERE tp.transaction_id = ?`,
    ).bind(id).all()
    const sources = await env.DB.prepare(
      `SELECT a.headline, a.publisher, a.canonical_url, a.publication_date, ts.source_role
       FROM transaction_sources ts JOIN articles a ON a.article_id = ts.article_id
       WHERE ts.transaction_id = ? ORDER BY a.publication_date`,
    ).bind(id).all()
    return json({ transaction: t, parties: parties.results, sources: sources.results })
  } catch {
    return fail('Database error', 500)
  }
}
