import { Env, json, fail, isAuthorised } from '../../_lib/http'
import { normaliseName, slugify } from '../../_lib/normalise'
import { maybePublish } from '../../_lib/autopublish'

const TX_TYPES = ['acquisition','minority_stake','divestment','merger','pe_investment','vc_funding','ipo',
  'follow_on_offer','preferential_allotment','qip','joint_venture','licensing','strategic_partnership','other']
const STATUSES = ['announced','pending','completed','terminated','unknown']
const BASES = ['enterprise_value','equity_value','investment_amount','consideration','undetermined']
const ROLES = ['acquirer','target','investor','seller','issuer','jv_partner','other']
const ENTITY_TYPES = ['company','pe_fund','vc_fund','strategic_investor','corporate_acquirer','other']
const TRACKED = ['transaction_value','stake_percentage','transaction_status','announcement_date','original_currency','value_unit','value_basis']

type Obj = Record<string, any>
const str = (v: any, max = 2000): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
// Undisclosed stays NULL. A zero is rejected as a value because it would mean "undisclosed" being faked as 0.
const num = (v: any): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)
const date = (v: any): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!isAuthorised(request, env)) return fail('Unauthorised', 401)
  let body: Obj
  try { body = await request.json() } catch { return fail('Invalid JSON', 400) }
  const articles: Obj[] = Array.isArray(body.articles) ? body.articles.slice(0, 200) : []
  const transactions: Obj[] = Array.isArray(body.transactions) ? body.transactions.slice(0, 100) : []
  const state: Obj = body.ingestion_state && typeof body.ingestion_state === 'object' ? body.ingestion_state : {}
  const result = { articles: 0, transactions_new: 0, transactions_updated: 0, auto_published: 0, skipped_deleted: 0, rejected: [] as string[] }

  try {
    for (const a of articles) {
      const url = str(a.canonical_url, 1000), headline = str(a.headline, 500), hash = str(a.content_hash, 100)
      if (!url || !headline || !hash) { result.rejected.push('article missing url/headline/hash'); continue }
      const status = ['pending','rejected','processed','failed','quota_wait'].includes(a.processing_status) ? a.processing_status : 'pending'
      await env.DB.prepare(
        `INSERT INTO articles (headline, publisher, canonical_url, original_url, publication_date, permitted_text_excerpt,
           content_hash, healthcare_relevance, transaction_relevance, processing_status, model_used, extraction_confidence, processing_error, source_kind)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(canonical_url) DO UPDATE SET processing_status = excluded.processing_status,
           healthcare_relevance = excluded.healthcare_relevance, transaction_relevance = excluded.transaction_relevance,
           model_used = excluded.model_used, extraction_confidence = excluded.extraction_confidence,
           processing_error = excluded.processing_error`,
      ).bind(headline, str(a.publisher, 200) ?? 'Unknown', url, str(a.original_url, 1000), date(a.publication_date),
        str(a.permitted_text_excerpt, 600), hash, a.healthcare_relevance ?? null, a.transaction_relevance ?? null,
        status, str(a.model_used, 100), a.extraction_confidence ?? null, str(a.processing_error, 500),
        a.source_kind === 'filing' ? 'filing' : 'news').run()
      result.articles++
    }

    for (const t of transactions) {
      const key = str(t.dedup_key, 300), title = str(t.transaction_title, 300)
      if (!key || !title || !TX_TYPES.includes(t.transaction_type)) { result.rejected.push(`bad transaction: ${key ?? title}`); continue }
      const stake = typeof t.stake_percentage === 'number' && t.stake_percentage > 0 && t.stake_percentage <= 100 ? t.stake_percentage : null
      const vals: Obj = {
        transaction_value: num(t.transaction_value), stake_percentage: stake,
        transaction_status: STATUSES.includes(t.transaction_status) ? t.transaction_status : 'unknown',
        announcement_date: date(t.announcement_date), original_currency: str(t.original_currency, 10),
        value_unit: str(t.value_unit, 20), value_basis: BASES.includes(t.value_basis) ? t.value_basis : 'undetermined',
      }
      const origin = ['pipeline','csv_import','manual'].includes(t.data_origin) ? t.data_origin : 'pipeline'
      const dead = await env.DB.prepare('SELECT 1 AS x FROM deleted_transactions WHERE dedup_key = ?').bind(key).first()
      if (dead) { result.skipped_deleted++; continue }  // you deleted this deal: never bring it back
      const existing = await env.DB.prepare('SELECT * FROM transactions WHERE dedup_key = ?').bind(key).first<Obj>()
      let txId: number
      if (!existing) {
        // Lands as pending. The auto-publish gate below decides whether it goes public.
        const r = await env.DB.prepare(
          `INSERT INTO transactions (dedup_key, transaction_title, transaction_type, announcement_date, agreement_date, completion_date,
             transaction_status, primary_sector, sub_sector, transaction_value, original_currency, value_unit, value_basis,
             stake_percentage, investment_amount, strategic_rationale, transaction_summary, confidence_score,
             conflicting_values, review_notes, publication_status, data_origin, value_conflict, date_inferred)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'pending_review', ?, ?, ?)`,
        ).bind(key, title, t.transaction_type, vals.announcement_date, date(t.agreement_date), date(t.completion_date),
          vals.transaction_status, str(t.primary_sector, 100), str(t.sub_sector, 100), vals.transaction_value,
          vals.original_currency, vals.value_unit, vals.value_basis, vals.stake_percentage, num(t.investment_amount),
          str(t.strategic_rationale), str(t.transaction_summary, 1500), typeof t.confidence_score === 'number' ? t.confidence_score : null,
          t.conflicting_values ? JSON.stringify(t.conflicting_values).slice(0, 2000) : null,
          Array.isArray(t.warnings) && t.warnings.length ? t.warnings.map(String).join('; ').slice(0, 1000) : null, origin,
          t.value_conflict ? 1 : 0, t.date_inferred ? 1 : 0).run()
        txId = r.meta.last_row_id as number
        result.transactions_new++
      } else {
        txId = existing.transaction_id as number
        // Only fill or correct fields the new record actually has. Never overwrite a value with NULL.
        for (const f of TRACKED) {
          const nv = vals[f]
          if (nv !== null && nv !== undefined && String(existing[f]) !== String(nv)) {
            await env.DB.prepare('INSERT INTO transaction_change_log (transaction_id, field_name, old_value, new_value) VALUES (?,?,?,?)')
              .bind(txId, f, existing[f] === null ? null : String(existing[f]), String(nv)).run()
            await env.DB.prepare(`UPDATE transactions SET ${f} = ?, updated_at = datetime('now') WHERE transaction_id = ?`).bind(nv, txId).run()
          }
        }
        if (t.value_conflict) await env.DB.prepare('UPDATE transactions SET value_conflict = 1 WHERE transaction_id = ?').bind(txId).run()
        if (t.date_inferred === false && vals.announcement_date) {
          await env.DB.prepare('UPDATE transactions SET date_inferred = 0 WHERE transaction_id = ?').bind(txId).run()
        }
        if (typeof t.confidence_score === 'number' && t.confidence_score > (existing.confidence_score ?? 0)) {
          await env.DB.prepare('UPDATE transactions SET confidence_score = ? WHERE transaction_id = ?').bind(t.confidence_score, txId).run()
        }
        result.transactions_updated++
      }

      for (const p of Array.isArray(t.parties) ? t.parties.slice(0, 20) : []) {
        const name = str(p.name, 200)
        if (!name || !ROLES.includes(p.role)) continue
        const norm = normaliseName(name)
        if (!norm) continue
        await env.DB.prepare(
          `INSERT INTO entities (entity_name, normalised_name, slug, entity_type, country, primary_sector)
           VALUES (?,?,?,?,?,?) ON CONFLICT(normalised_name) DO NOTHING`,
        ).bind(name, norm, slugify(name), ENTITY_TYPES.includes(p.entity_type) ? p.entity_type : 'company',
          str(p.country, 60), str(t.primary_sector, 100)).run()
        const ent = await env.DB.prepare('SELECT entity_id FROM entities WHERE normalised_name = ?').bind(norm).first<{ entity_id: number }>()
        if (!ent) continue
        await env.DB.prepare(
          `INSERT OR IGNORE INTO transaction_parties (transaction_id, entity_id, party_role, stake_percentage, investment_amount)
           VALUES (?,?,?,?,?)`,
        ).bind(txId, ent.entity_id, p.role, typeof p.stake_percentage === 'number' ? p.stake_percentage : null, num(p.investment_amount)).run()
      }

      let linked = 0
      for (const [i, u] of (Array.isArray(t.source_urls) ? t.source_urls.slice(0, 20) : []).entries()) {
        const art = await env.DB.prepare('SELECT article_id FROM articles WHERE canonical_url = ?').bind(String(u)).first<{ article_id: number }>()
        if (!art) continue
        const r = await env.DB.prepare(
          `INSERT OR IGNORE INTO transaction_sources (transaction_id, article_id, source_role) VALUES (?,?,?)`,
        ).bind(txId, art.article_id, i === 0 && !existing ? 'primary' : 'corroborating').run()
        linked += r.meta.changes ?? 0
      }
      await env.DB.prepare(
        `UPDATE transactions SET corroboration_count = (SELECT COUNT(*) FROM transaction_sources WHERE transaction_id = ?) WHERE transaction_id = ?`,
      ).bind(txId, txId).run()
      if (await maybePublish(env, txId)) result.auto_published++
    }

    for (const [k, v] of Object.entries(state)) {
      if (!/^[a-z0-9_-]{1,60}$/.test(k)) continue
      await env.DB.prepare(
        `INSERT INTO ingestion_state (key, value, updated_at) VALUES (?,?,datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
      ).bind(k, String(v).slice(0, 500)).run()
    }
    return json(result, 200, { 'cache-control': 'no-store' })
  } catch (e) {
    return fail('Import failed', 500)
  }
}
