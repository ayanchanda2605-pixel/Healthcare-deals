import { Env, json, fail, isAuthorised, intParam } from '../../_lib/http'

type Obj = Record<string, any>

// GET  ?status=published|pending_review|rejected|all &q= &page=   -> records with parties and sources
// POST { action: "hide"|"publish"|"delete"|"update", ids: [..], fields?: {...}, reason?: "..." }
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!isAuthorised(request, env)) return fail('Unauthorised', 401)
  const p = new URL(request.url).searchParams
  const status = p.get('status') || 'all'
  const page = intParam(p.get('page'), 1, 1, 1000)
  const where: string[] = []
  const args: (string | number)[] = []
  if (['published', 'pending_review', 'rejected'].includes(status)) { where.push('t.publication_status = ?'); args.push(status) }
  const q = (p.get('q') || '').trim().slice(0, 100)
  if (q) { where.push('(t.transaction_title LIKE ? OR t.transaction_summary LIKE ?)'); args.push(`%${q}%`, `%${q}%`) }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : ''
  try {
    const rows = await env.DB.prepare(
      `SELECT t.transaction_id, t.transaction_title, t.transaction_type, t.announcement_date, t.transaction_status,
              t.transaction_value, t.original_currency, t.value_unit, t.value_basis, t.stake_percentage,
              t.primary_sector, t.confidence_score, t.publication_status, t.trust_level, t.auto_publish_reason,
              t.review_notes, t.date_inferred, t.value_conflict, t.transaction_summary, t.updated_at,
              (SELECT GROUP_CONCAT(e.entity_name || ' (' || tp.party_role || ')', '; ') FROM transaction_parties tp
                 JOIN entities e ON e.entity_id = tp.entity_id WHERE tp.transaction_id = t.transaction_id) AS parties,
              (SELECT GROUP_CONCAT(a.publisher || '|' || a.canonical_url, ' ## ') FROM transaction_sources ts
                 JOIN articles a ON a.article_id = ts.article_id WHERE ts.transaction_id = t.transaction_id) AS sources
       FROM transactions t ${whereSql} ORDER BY t.updated_at DESC, t.transaction_id DESC LIMIT 50 OFFSET ?`,
    ).bind(...args, (page - 1) * 50).all()
    const counts = await env.DB.prepare(
      `SELECT publication_status AS s, COUNT(*) AS n FROM transactions GROUP BY publication_status`).all()
    return json({ data: rows.results, counts: counts.results }, 200, { 'cache-control': 'no-store' })
  } catch { return fail('Database error', 500) }
}

const EDITABLE: Record<string, (v: any) => any> = {
  transaction_title: v => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 300) : undefined),
  transaction_summary: v => (typeof v === 'string' ? v.trim().slice(0, 1500) || null : undefined),
  strategic_rationale: v => (typeof v === 'string' ? v.trim().slice(0, 2000) || null : undefined),
  announcement_date: v => (v === null || v === '' ? null : /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined),
  agreement_date: v => (v === null || v === '' ? null : /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined),
  completion_date: v => (v === null || v === '' ? null : /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined),
  transaction_status: v => (['announced', 'pending', 'completed', 'terminated', 'unknown'].includes(v) ? v : undefined),
  transaction_value: v => (v === null || v === '' ? null : typeof v === 'number' && v > 0 ? v : undefined),
  original_currency: v => (v === null || v === '' ? null : typeof v === 'string' ? v.trim().toUpperCase().slice(0, 10) : undefined),
  value_unit: v => (v === null || v === '' ? null : typeof v === 'string' ? v.trim().toLowerCase().slice(0, 20) : undefined),
  value_basis: v => (['enterprise_value', 'equity_value', 'investment_amount', 'consideration', 'undetermined'].includes(v) ? v : undefined),
  stake_percentage: v => (v === null || v === '' ? null : typeof v === 'number' && v > 0 && v <= 100 ? v : undefined),
  primary_sector: v => (v === null || v === '' ? null : typeof v === 'string' ? v.trim().slice(0, 100) : undefined),
  sub_sector: v => (v === null || v === '' ? null : typeof v === 'string' ? v.trim().slice(0, 100) : undefined),
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!isAuthorised(request, env)) return fail('Unauthorised', 401)
  let body: Obj
  try { body = await request.json() } catch { return fail('Invalid JSON', 400) }
  const ids: number[] = Array.isArray(body.ids) ? body.ids.filter((n: any) => Number.isInteger(n)).slice(0, 100) : []
  if (!ids.length) return fail('ids required', 400)
  const action = String(body.action || '')
  const reason = typeof body.reason === 'string' ? body.reason.slice(0, 300) : null
  let changed = 0
  try {
    if (action === 'hide') {
      for (const id of ids) {
        const r = await env.DB.prepare(`UPDATE transactions SET publication_status = 'rejected', updated_at = datetime('now') WHERE transaction_id = ?`).bind(id).run()
        changed += r.meta.changes ?? 0
      }
    } else if (action === 'publish') {
      for (const id of ids) {
        const r = await env.DB.prepare(
          `UPDATE transactions SET publication_status = 'published', trust_level = 'verified', auto_publish_reason = 'published by editor',
             published_at = datetime('now'), last_verified_at = datetime('now'), updated_at = datetime('now') WHERE transaction_id = ?`).bind(id).run()
        changed += r.meta.changes ?? 0
      }
    } else if (action === 'delete') {
      for (const id of ids) {
        const t = await env.DB.prepare(
          `SELECT dedup_key, transaction_title, transaction_type, announcement_date,
             (SELECT GROUP_CONCAT(e.entity_name, '||') FROM transaction_parties tp JOIN entities e ON e.entity_id = tp.entity_id
                WHERE tp.transaction_id = t.transaction_id AND tp.party_role IN ('acquirer','investor','jv_partner')) AS acquirers,
             (SELECT GROUP_CONCAT(e.entity_name, '||') FROM transaction_parties tp JOIN entities e ON e.entity_id = tp.entity_id
                WHERE tp.transaction_id = t.transaction_id AND tp.party_role IN ('target','issuer')) AS targets
           FROM transactions t WHERE transaction_id = ?`).bind(id).first<Obj>()
        if (!t) continue
        await env.DB.prepare(
          'INSERT OR REPLACE INTO deleted_transactions (dedup_key, title, reason, transaction_type, announcement_date, acquirers, targets) VALUES (?,?,?,?,?,?,?)',
        ).bind(t.dedup_key, t.transaction_title, reason, t.transaction_type, t.announcement_date, t.acquirers, t.targets).run()
        const r = await env.DB.prepare('DELETE FROM transactions WHERE transaction_id = ?').bind(id).run()  // parties, sources, change log cascade
        if ((r.meta.changes ?? 0) > 0) changed++  // the count includes cascaded rows, so count deals instead
      }
      // remove companies that no longer appear in any deal
      await env.DB.prepare('DELETE FROM entities WHERE entity_id NOT IN (SELECT entity_id FROM transaction_parties)').run()
    } else if (action === 'update') {
      if (ids.length !== 1 || !body.fields || typeof body.fields !== 'object') return fail('update needs one id and fields', 400)
      const id = ids[0]
      const cur = await env.DB.prepare('SELECT * FROM transactions WHERE transaction_id = ?').bind(id).first<Obj>()
      if (!cur) return fail('Not found', 404)
      // check every field first so a bad value cannot leave a half-saved edit
      const checked: [string, any][] = []
      for (const [k, v] of Object.entries(body.fields as Obj)) {
        const clean = EDITABLE[k]?.(v)
        if (!(k in EDITABLE) || clean === undefined) return fail(`Invalid value for ${k}`, 400)
        checked.push([k, clean])
      }
      for (const [k, clean] of checked) {
        if (String(cur[k] ?? '') === String(clean ?? '')) continue
        await env.DB.prepare('INSERT INTO transaction_change_log (transaction_id, field_name, old_value, new_value, changed_by) VALUES (?,?,?,?,?)')
          .bind(id, k, cur[k] === null ? null : String(cur[k]), clean === null ? null : String(clean), 'editor').run()
        await env.DB.prepare(`UPDATE transactions SET ${k} = ?, updated_at = datetime('now') WHERE transaction_id = ?`).bind(clean, id).run()
        if (k === 'announcement_date') await env.DB.prepare('UPDATE transactions SET date_inferred = 0 WHERE transaction_id = ?').bind(id).run()
        changed++
      }
    } else {
      return fail('action must be hide, publish, delete or update', 400)
    }
    return json({ changed }, 200, { 'cache-control': 'no-store' })
  } catch { return fail('Database error', 500) }
}
