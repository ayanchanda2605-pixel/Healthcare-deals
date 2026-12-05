import { useScrollY } from './motion'

// Abstract deal network: companies as nodes, transactions as lines. Draws once, then drifts slightly with scroll.
const NODES: [number, number, number][] = [
  [90, 120, 5], [250, 70, 3], [330, 190, 7], [180, 260, 4], [440, 110, 4], [520, 250, 6], [640, 160, 3],
  [410, 330, 4], [250, 400, 6], [560, 410, 3], [690, 320, 5], [120, 380, 3], [740, 90, 4], [350, 30, 3],
]
const EDGES: [number, number][] = [[0, 1], [1, 2], [0, 3], [2, 3], [2, 4], [4, 5], [5, 6], [2, 7], [7, 8], [3, 8], [5, 9], [9, 10], [5, 10], [3, 11], [6, 12], [1, 13], [13, 4], [7, 5], [8, 11]]

export default function HeroNetwork() {
  const y = useScrollY()
  const shift = Math.min(y, 700)
  return (
    <svg viewBox="0 0 800 460" className="h-full w-full" aria-hidden="true" preserveAspectRatio="xMidYMid slice"
      style={{ transform: `translate3d(0, ${shift * 0.18}px, 0)`, willChange: 'transform' }}>
      <g stroke="#5fb8c4" strokeOpacity="0.32" strokeWidth="1" fill="none">
        {EDGES.map(([a, b], i) => {
          const [x1, y1] = NODES[a], [x2, y2] = NODES[b]
          const len = Math.round(Math.hypot(x2 - x1, y2 - y1))
          return <line key={i} className="net-line" x1={x1} y1={y1} x2={x2} y2={y2} style={{ ['--len' as any]: len, ['--d' as any]: `${0.3 + i * 0.09}s` }} />
        })}
      </g>
      <g>
        {NODES.map(([x, yy, r], i) => (
          <g key={i} className="net-node" style={{ ['--d' as any]: `${0.5 + i * 0.07}s` }}>
            <circle cx={x} cy={yy} r={r + 6} fill="#5fb8c4" fillOpacity="0.07" />
            <circle cx={x} cy={yy} r={r} fill={i % 4 === 0 ? '#5fb8c4' : '#c9d3e6'} fillOpacity={i % 4 === 0 ? 0.95 : 0.7} />
          </g>
        ))}
      </g>
    </svg>
  )
}
