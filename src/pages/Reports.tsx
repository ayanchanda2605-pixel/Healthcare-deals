import { Empty, PageHeader } from '../components/ui'

export default function Reports() {
  return (
    <div>
      <PageHeader title="Reports" subtitle="Monthly, quarterly, sector and PE/VC reports generated from the published database." />
      <Empty message="No reports published yet. Reports will be generated from reviewed database records once enough data exists. Nothing on this page is illustrative." />
    </div>
  )
}
