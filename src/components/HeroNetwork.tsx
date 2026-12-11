import { useScrollY } from './motion'

// Abstract deal network: companies as nodes, transactions as lines. Draws in
// once, then breathes gently forever - a live system in the background, not
// a one-shot entrance animation that goes still the moment it's finished.
const NODES: [number, number, number][] = [
  [90, 120, 5], [250, 70, 3], [330, 190, 7], [180, 260, 4], [440, 110, 4], [520, 250, 6], [640, 160, 3],
  [410, 330, 4], [250, 400, 6], [560, 410, 3], [690, 320, 5], [120, 380, 3], [740, 90, 4], [350, 30, 3],
  [600, 60, 3], [760, 260, 4], [60, 250, 3], [470, 410, 4],
]
const EDGES: [number, number][] = [
  [0, 1], [1, 2], [0, 3], [2, 3], [2, 4], [4, 5], [5, 6], [2, 7], [7, 8], [3, 8], [5, 9], [9, 10], [5, 10],
  [3, 11], [6, 12], [1, 13], [13, 4], [7, 5], [8, 11], [6, 14], [10, 15], [16, 11], [8, 17], [9, 17],
]

// Deterministic pseudo-stagger so the breathing feels organic rather than
// every node pulsing in lockstep, without relying on Math.random() per render.
const breatheDelay = (i: number) => `${(i * 0.37) % 4}s`
const breatheDur = (i: number) => `${4 + (i % 5) * 0.6}s`

export default function HeroNetwork({ accentCount = 4 }: { accentCount?: number }) {
  const y = useScrollY()
  const shift = Math.min(y, 700)
  return (
    <svg viewBox="0 0 800 460" className="h-full w-full" aria-hidden="true" preserveAspectRatio="xMidYMid slice"
      style={{ transform: `translate3d(0, ${shift * 0.12}px, 0) scale(${1 + Math.min(shift, 500) * 0.00012})`, willChange: 'transform' }}>
      <g stroke="#5fb8c4" strokeOpacity="0.32" strokeWidth="1" fill="none">
        {EDGES.map(([a, b], i) => {
          const [x1, y1] = NODES[a], [x2, y2] = NODES[b]
          const len = Math.round(Math.hypot(x2 - x1, y2 - y1))
          return <line key={i} className="net-line" x1={x1} y1={y1} x2={x2} y2={y2} style={{ ['--len' as any]: len, ['--d' as any]: `${0.25 + i * 0.07}s` }} />
        })}
      </g>
      <g>
        {NODES.map(([x, yy, r], i) => {
          const bright = i % Math.max(1, Math.round(NODES.length / accentCount)) === 0
          return (
            <g key={i} className="net-node"
              style={{ ['--d' as any]: `${0.45 + i * 0.06}s`, ['--bd' as any]: breatheDur(i), ['--bdelay' as any]: breatheDelay(i) }}>
              <circle cx={x} cy={yy} r={r + 6} fill="#5fb8c4" fillOpacity="0.07" />
              <circle cx={x} cy={yy} r={r} fill={bright ? '#d9ad66' : '#c9d3e6'} fillOpacity={bright ? 0.95 : 0.65} />
            </g>
          )
        })}
      </g>
    </svg>
  )
}
