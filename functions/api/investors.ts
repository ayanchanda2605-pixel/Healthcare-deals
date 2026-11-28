import { Env, json, fail } from '../_lib/http'

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  try {
    const rows = await env.DB.prepare(
      `SELECT e.entity_name, e.slug, e.entity_type,
              COUNT(DISTINCT t.transaction_id) AS deals,
              MAX(t.announcement_date) AS latest_deal
       FROM entities e
       JOIN transaction_parties tp ON tp.entity_id = e.entity_id AND tp.party_role IN ('acquirer','investor')
       JOIN transactions t ON t.transaction_id = tp.transaction_id AND t.publication_status = 'published'
       GROUP BY e.entity_id ORDER BY deals DESC, e.entity_name LIMIT 200`).all()
    return json({ data: rows.results })
  } catch { return fail('Database error', 500) }
}
