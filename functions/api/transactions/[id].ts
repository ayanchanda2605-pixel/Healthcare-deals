import { Env, json, fail } from '../../_lib/http'

export const onRequestGet: PagesFunction<Env> = async ({ params, env }) => {
  const id = Number(params.id)
  if (!Number.isInteger(id) || id < 1) return fail('Invalid id', 400)
  try {
    const t = await env.DB.prepare(
      `SELECT transaction_id, transaction_title, transaction_type, announcement_date, agreement_date, completion_date,
              transaction_status, primary_sector, sub_sector, transaction_value, original_currency, value_unit, value_basis,
              stake_percentage, investment_amount, strategic_rationale, transaction_summary, confidence_score,
              corroboration_count, conflicting_values, review_notes, trust_level, auto_publish_reason, date_inferred,
              published_at, created_at, updated_at, last_verified_at
       FROM transactions WHERE transaction_id = ? AND publication_status = 'published'`,
    ).bind(id).first()
    if (!t) return fail('Not found', 404)
    const parties = await env.DB.prepare(
      `SELECT e.entity_name, e.slug, e.entity_type, e.description, tp.party_role, tp.stake_percentage, tp.investment_amount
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
