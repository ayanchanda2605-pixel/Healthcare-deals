import { Env, json, fail, intParam } from '../_lib/http'

const SORTS: Record<string, string> = {
  date: 't.announcement_date',
  value: 't.transaction_value',
  title: 't.transaction_title',
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url)
  const p = url.searchParams
  const page = intParam(p.get('page'), 1, 1, 10000)
  const pageSize = intParam(p.get('pageSize'), 25, 1, 100)
  const sortCol = SORTS[p.get('sort') || 'date'] || SORTS.date
  const dir = p.get('dir') === 'asc' ? 'ASC' : 'DESC'

  const where: string[] = ["t.publication_status = 'published'"]
  const args: (string | number)[] = []

  const q = (p.get('q') || '').trim().slice(0, 100)
  if (q) {
    where.push('(t.transaction_title LIKE ? OR t.transaction_summary LIKE ?)')
    args.push(`%${q}%`, `%${q}%`)
  }
  const eq: [string, string][] = [
    ['sector', 't.primary_sector'],
    ['subSector', 't.sub_sector'],
    ['type', 't.transaction_type'],
    ['status', 't.transaction_status'],
  ]
  for (const [param, col] of eq) {
    const v = p.get(param)
    if (v) { where.push(`${col} = ?`); args.push(v.slice(0, 100)) }
  }
  const from = p.get('from'), to = p.get('to')
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) { where.push('t.announcement_date >= ?'); args.push(from) }
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) { where.push('t.announcement_date <= ?'); args.push(to) }
  const minV = p.get('minValue'), maxV = p.get('maxValue')
  if (minV && !Number.isNaN(Number(minV))) { where.push('t.transaction_value >= ?'); args.push(Number(minV)) }
  if (maxV && !Number.isNaN(Number(maxV))) { where.push('t.transaction_value <= ?'); args.push(Number(maxV)) }
  const party = (role: string, param: string) => {
    const v = (p.get(param) || '').trim().slice(0, 100)
    if (v) {
      where.push(`EXISTS (SELECT 1 FROM transaction_parties tp JOIN entities e ON e.entity_id = tp.entity_id
        WHERE tp.transaction_id = t.transaction_id AND tp.party_role IN (${role}) AND e.entity_name LIKE ?)`)
      args.push(`%${v}%`)
    }
  }
  party("'acquirer','investor'", 'acquirer')
  party("'target','issuer'", 'target')

  const whereSql = where.join(' AND ')
  try {
    const total = await env.DB.prepare(`SELECT COUNT(*) AS n FROM transactions t WHERE ${whereSql}`)
      .bind(...args).first<{ n: number }>()
    // NULL values sort last when sorting by value
    const nullsLast = sortCol === SORTS.value ? `t.transaction_value IS NULL, ` : ''
    const rows = await env.DB.prepare(
      `SELECT t.transaction_id, t.transaction_title, t.transaction_type, t.announcement_date,
              t.transaction_status, t.primary_sector, t.sub_sector, t.transaction_value,
              t.original_currency, t.value_unit, t.value_basis, t.stake_percentage, t.trust_level, t.corroboration_count, t.published_at,
              (SELECT GROUP_CONCAT(e.entity_name, '; ') FROM transaction_parties tp JOIN entities e ON e.entity_id = tp.entity_id
                 WHERE tp.transaction_id = t.transaction_id AND tp.party_role IN ('acquirer','investor')) AS acquirers,
              (SELECT GROUP_CONCAT(e.entity_name, '; ') FROM transaction_parties tp JOIN entities e ON e.entity_id = tp.entity_id
                 WHERE tp.transaction_id = t.transaction_id AND tp.party_role IN ('target','issuer')) AS targets,
              (SELECT a.canonical_url FROM transaction_sources ts JOIN articles a ON a.article_id = ts.article_id
                 WHERE ts.transaction_id = t.transaction_id ORDER BY ts.source_role = 'primary' DESC LIMIT 1) AS source_url
       FROM transactions t WHERE ${whereSql}
       ORDER BY ${nullsLast}${sortCol} ${dir}, t.transaction_id DESC
       LIMIT ? OFFSET ?`,
    ).bind(...args, pageSize, (page - 1) * pageSize).all()
    return json({ page, pageSize, total: total?.n ?? 0, data: rows.results })
  } catch (e) {
    return fail('Database error', 500)
  }
}
