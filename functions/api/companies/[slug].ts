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
    // other parties in this company's published deals
    const others = await env.DB.prepare(
      `SELECT o.entity_name, o.slug, o.entity_type, COUNT(DISTINCT t.transaction_id) AS deals
       FROM transaction_parties me
       JOIN entities en ON en.entity_id = me.entity_id AND en.slug = ?
       JOIN transactions t ON t.transaction_id = me.transaction_id AND t.publication_status = 'published'
       JOIN transaction_parties tp ON tp.transaction_id = t.transaction_id AND tp.entity_id != me.entity_id
       JOIN entities o ON o.entity_id = tp.entity_id
       GROUP BY o.entity_id ORDER BY deals DESC, o.entity_name LIMIT 12`).bind(slug).all()
    return json({ entity: e, transactions: deals.results, counterparties: others.results })
  } catch { return fail('Database error', 500) }
}
