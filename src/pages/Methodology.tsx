import { Card, PageHeader } from '../components/ui'
import { TRUST, formatDate, timeAgo, useApi } from '../services/api'

const sections: [string, string[]][] = [
  ['What is covered', [
    'Publicly reported deals involving Indian healthcare businesses: mergers and acquisitions, private equity and venture capital, share offerings, joint ventures and licensing deals.',
    'Six sectors: pharma, hospitals and healthcare services, diagnostics, medical devices, biotech and life sciences, and health technology. The start date is 1 January 2024.',
    'This is not a complete census. Private deals that are never announced, and articles behind paywalls, are not seen.',
  ]],
  ['Where the data comes from', [
    'Only public RSS feeds and official exchange or regulator notices whose terms allow automated reading. Paywalls, logins and bot blocks are never bypassed.',
    'A scheduled job reads these sources every hour. This page checks for new deals every minute while it is open and adds them without a reload.',
  ]],
  ['How a deal gets published', [
    'Keyword rules and a quick AI screen drop most articles. An AI model then reads the rest and fills a fixed form. Software checks that every figure it gives actually appears in the article text, and removes any that do not.',
    'A deal goes live by itself only if it passes strict rules: a named target and a named buyer or investor, high model confidence, no disagreement between sources on a figure, and a good enough source. Everything else waits for the editor.',
    'The editor can hide, edit or permanently delete any deal. A deleted deal is remembered and will not come back.',
  ]],
  ['Sourcing labels', Object.entries(TRUST).filter(([k]) => k !== 'pending').map(([, v]) => `${v.label}: ${v.text}`)],
  ['Duplicates', [
    'One deal is shown once, with all its articles linked. Records match on buyer and target names, deal type and date. If a match is uncertain, the two records stay separate.',
  ]],
  ['Money figures', [
    'Undisclosed values are blank, never zero. Currency and unit are shown as reported. Enterprise value, equity value and investment amount are labelled separately and are not added together. Nothing is converted between currencies.',
  ]],
  ['Limits', [
    'Software can misread an article, and reported figures can differ between publications. Automatic publishing trades some accuracy for speed, which is why each deal carries a sourcing label. Check the original source before relying on any number.',
  ]],
]

export default function Methodology() {
  const s = useApi<{ lastSuccessfulRun: string | null }>('/api/status')
  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader title="Method" subtitle="How deals are found, checked and published." />
      {sections.map(([h, ps]) => (
        <Card key={h} title={h}>{ps.map((p, i) => <p key={i} className="mb-2 text-[15px] leading-relaxed last:mb-0">{p}</p>)}</Card>
      ))}
      <Card title="Last pipeline run"><p className="text-sm">{s.data?.lastSuccessfulRun ? `${formatDate(s.data.lastSuccessfulRun)} (${timeAgo(s.data.lastSuccessfulRun)})` : 'Not available yet'}</p></Card>
    </div>
  )
}
