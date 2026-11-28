import { Env, json, fail } from '../../_lib/http'

export const onRequestGet: PagesFunction<Env> = async ({ params, env }) => {
  const slug = String(params.slug || '').slice(0, 120)
  try {
    const e = await env.DB.prepare(
      `SELECT entity_name, slug, entity_type, website, headquarters, country, primary_sector, description
       FROM entities WHERE slug = ?`).bind(slug).first()
    if (!e) return fail('Not found', 404)
    const deals = await env.DB.prepare(
      `SELECT t.transaction_id, t.transaction_title, t.transaction_type, t.announcement_date, t.transaction_status,
              t.transaction_value, t.original_currency, t.value_unit, tp.party_role
       FROM transaction_parties tp
       JOIN transactions t ON t.transaction_id = tp.transaction_id AND t.publication_status = 'published'
       JOIN entities en ON en.entity_id = tp.entity_id
       WHERE en.slug = ? ORDER BY t.announcement_date DESC`).bind(slug).all()
    return json({ entity: e, transactions: deals.results })
  } catch { return fail('Database error', 500) }
}
