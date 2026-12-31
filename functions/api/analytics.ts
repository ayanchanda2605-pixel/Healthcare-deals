import { Env, json, fail } from '../_lib/http'

// All counts come from published rows only. NULL values are excluded from sums, never treated as zero.
export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const pub = "publication_status = 'published'"
  try {
    const [totals, monthly, quarterly, sectors, types, pevc, largest, sums, trust, parties] = await Promise.all([
      env.DB.prepare(`SELECT COUNT(*) AS total,
          SUM(CASE WHEN transaction_value IS NOT NULL THEN 1 ELSE 0 END) AS with_value,
          SUM(CASE WHEN transaction_type IN ('pe_investment','vc_funding') THEN 1 ELSE 0 END) AS pe_vc,
          MAX(updated_at) AS last_update,
          MIN(announcement_date) AS earliest_date, MAX(announcement_date) AS latest_date
          FROM transactions WHERE ${pub}`).first(),
      env.DB.prepare(`SELECT substr(announcement_date,1,7) AS month, COUNT(*) AS deals FROM transactions
          WHERE ${pub} AND announcement_date IS NOT NULL GROUP BY month ORDER BY month`).all(),
      env.DB.prepare(`SELECT substr(announcement_date,1,4) || '-Q' || ((CAST(substr(announcement_date,6,2) AS INTEGER)+2)/3) AS quarter,
          COUNT(*) AS deals FROM transactions WHERE ${pub} AND announcement_date IS NOT NULL GROUP BY quarter ORDER BY quarter`).all(),
      env.DB.prepare(`SELECT COALESCE(primary_sector,'Unclassified') AS sector, COUNT(*) AS deals FROM transactions
          WHERE ${pub} GROUP BY sector ORDER BY deals DESC`).all(),
      env.DB.prepare(`SELECT transaction_type, COUNT(*) AS deals FROM transactions WHERE ${pub}
          GROUP BY transaction_type ORDER BY deals DESC`).all(),
      env.DB.prepare(`SELECT substr(announcement_date,1,7) AS month, transaction_type, COUNT(*) AS deals FROM transactions
          WHERE ${pub} AND transaction_type IN ('pe_investment','vc_funding') AND announcement_date IS NOT NULL
          GROUP BY month, transaction_type ORDER BY month`).all(),
      env.DB.prepare(`SELECT transaction_id, transaction_title, transaction_value, original_currency, value_unit, value_basis
          FROM transactions WHERE ${pub} AND transaction_value IS NOT NULL
          ORDER BY transaction_value DESC LIMIT 10`).all(),
      // Disclosed values grouped by currency + unit + basis so incomparable measures are never added together.
      env.DB.prepare(`SELECT original_currency, value_unit, value_basis, COUNT(*) AS deals, SUM(transaction_value) AS total
          FROM transactions WHERE ${pub} AND transaction_value IS NOT NULL
          GROUP BY original_currency, value_unit, value_basis ORDER BY total DESC`).all(),
      env.DB.prepare(`SELECT trust_level, COUNT(*) AS deals FROM transactions WHERE ${pub} GROUP BY trust_level`).all(),
      // distinct buyers/investors and companies that appear in at least one published deal
      env.DB.prepare(`SELECT COUNT(DISTINCT CASE WHEN tp.party_role IN ('acquirer','investor','jv_partner') THEN tp.entity_id END) AS investors,
          COUNT(DISTINCT CASE WHEN tp.party_role IN ('target','issuer') THEN tp.entity_id END) AS companies
          FROM transaction_parties tp JOIN transactions t ON t.transaction_id = tp.transaction_id AND t.${pub}`).first(),
    ])
    return json({
      totals: { ...(totals as object), ...(parties as object) }, monthly: monthly.results, quarterly: quarterly.results, sectors: sectors.results,
      types: types.results, pevc: pevc.results, largest: largest.results, disclosedValueGroups: sums.results, trust: trust.results,
    })
  } catch { return fail('Database error', 500) }
}
