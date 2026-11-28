import { Env, json, fail, intParam } from '../_lib/http'

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const p = new URL(request.url).searchParams
  const page = intParam(p.get('page'), 1, 1, 10000)
  const pageSize = intParam(p.get('pageSize'), 30, 1, 100)
  const q = (p.get('q') || '').trim().slice(0, 100)
  const args: (string | number)[] = []
  let extra = ''
  if (q) { extra = 'AND e.entity_name LIKE ?'; args.push(`%${q}%`) }
  try {
    const rows = await env.DB.prepare(
      `SELECT e.entity_name, e.slug, e.primary_sector, e.headquarters, COUNT(DISTINCT t.transaction_id) AS deals
       FROM entities e
       JOIN transaction_parties tp ON tp.entity_id = e.entity_id
       JOIN transactions t ON t.transaction_id = tp.transaction_id AND t.publication_status = 'published'
       WHERE e.entity_type = 'company' ${extra}
       GROUP BY e.entity_id ORDER BY deals DESC, e.entity_name LIMIT ? OFFSET ?`,
    ).bind(...args, pageSize, (page - 1) * pageSize).all()
    return json({ page, pageSize, data: rows.results })
  } catch { return fail('Database error', 500) }
}
