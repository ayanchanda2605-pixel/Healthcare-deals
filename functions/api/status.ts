import { Env, json, fail } from '../_lib/http'

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  try {
    const state = await env.DB.prepare(
      `SELECT key, value FROM ingestion_state WHERE key IN ('last_successful_run','last_quota_failure')`).all()
    const published = await env.DB.prepare(
      `SELECT COUNT(*) AS n, MAX(updated_at) AS latest, MAX(transaction_id) AS latest_id FROM transactions WHERE publication_status = 'published'`).first()
    const map: Record<string, string> = {}
    for (const r of state.results as { key: string; value: string }[]) map[r.key] = r.value
    return json({ lastSuccessfulRun: map.last_successful_run ?? null, publishedTransactions: published?.n ?? 0,
      latestUpdate: published?.latest ?? null, latestId: published?.latest_id ?? null }, 200, { 'cache-control': 'public, max-age=30' })
  } catch { return fail('Database error', 500) }
}
