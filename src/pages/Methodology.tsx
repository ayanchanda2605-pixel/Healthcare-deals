import { Card, PageHeader } from '../components/ui'
import { formatDate, useApi } from '../services/api'

const sections: [string, string[]][] = [
  ['Coverage', [
    'Publicly reported transactions involving Indian healthcare businesses: M&A, private equity and venture capital, capital markets offerings, joint ventures and material licensing deals.',
    'Six sectors: pharmaceuticals, hospitals and healthcare services, diagnostics, medical devices, biotechnology and life sciences, and healthcare technology.',
    'Foreign deals are included only where there is a meaningful Indian connection. The target historical start date is 1 January 2024.',
  ]],
  ['Sources', [
    'Only public RSS feeds and permitted public pages are used. Paywalls, logins and anti-bot protections are never bypassed.',
    'Historical coverage depends on what free sources and manually supplied links allow. It is not complete and should not be read as a full market census.',
  ]],
  ['AI processing', [
    'Articles are first filtered by keyword rules. A language model then classifies and extracts structured fields. Every output is validated against a strict schema.',
    'Where the model sees only a headline or short excerpt, fields it cannot support are left blank. Values are never estimated.',
  ]],
  ['Review and publication', [
    'Every record is held in a review queue and is published only after a human check against the source article. The AI confidence score is an internal quality signal. It is not the probability that a deal occurred.',
  ]],
  ['Deduplication', [
    'One transaction is shown once, with all supporting articles linked. Records are matched on normalised acquirer and target names, deal type and announcement month. Uncertain matches are kept separate rather than merged.',
  ]],
  ['Financial data definitions', [
    'Undisclosed values are blank, never zero. Currency and unit are shown as reported. Enterprise value, equity value, investment amount and consideration are labelled separately and are not added together. No currency conversion is applied.',
  ]],
  ['Limitations', [
    'Private and confidential transactions are not captured. Reported values can differ between publications. Some records may contain errors despite review. Verify against the original source before relying on any figure.',
  ]],
]

export default function Methodology() {
  const s = useApi<{ lastSuccessfulRun: string | null }>('/api/status')
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title="Methodology" subtitle="How the data is collected, checked and presented." />
      {sections.map(([h, ps]) => (
        <Card key={h} title={h}>{ps.map((p, i) => <p key={i} className="mb-2 text-sm leading-relaxed last:mb-0">{p}</p>)}</Card>
      ))}
      <Card title="Last successful pipeline run"><p className="text-sm">{s.data?.lastSuccessfulRun ? formatDate(s.data.lastSuccessfulRun) : 'Not available yet'}</p></Card>
    </div>
  )
}
