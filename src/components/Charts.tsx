import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useInView } from './motion'

const AXIS = { fontSize: 12, fill: '#5e6b7e' }
const TIP = { border: '1px solid #dbe1ea', borderRadius: 2, fontSize: 13, boxShadow: '0 8px 24px -10px rgba(10,23,48,.3)' }

// Charts mount when scrolled into view, so the entrance animation plays where the reader sees it.
function Gate({ height, children }: { height: number; children: React.ReactNode }) {
  const [ref, seen] = useInView<HTMLDivElement>('0px 0px -5% 0px')
  return <div ref={ref} style={{ height }}>{seen ? children : null}</div>
}

export function SimpleBar({ data, xKey, yKey = 'deals', height = 240, horizontal = false, colorFor }:
  { data: Record<string, any>[]; xKey: string; yKey?: string; height?: number; horizontal?: boolean; colorFor?: (row: Record<string, any>) => string }) {
  return (
    <Gate height={height}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ left: 0, right: 8, top: 4 }}>
          <CartesianGrid strokeDasharray="2 4" stroke="#dbe1ea" vertical={!horizontal} horizontal={!horizontal} />
          {horizontal ? (
            <>
              <XAxis type="number" allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey={xKey} tick={AXIS} width={150} axisLine={false} tickLine={false} />
            </>
          ) : (
            <>
              <XAxis dataKey={xKey} tick={AXIS} axisLine={{ stroke: '#dbe1ea' }} tickLine={false} />
              <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} width={28} />
            </>
          )}
          <Tooltip cursor={{ fill: '#e0eff1' }} contentStyle={TIP} />
          <Bar dataKey={yKey} fill="#1d6f7a" radius={horizontal ? [0, 2, 2, 0] : [2, 2, 0, 0]} maxBarSize={26} animationDuration={900} animationEasing="ease-out">
            {colorFor && data.map((row, i) => <Cell key={i} fill={colorFor(row)} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </Gate>
  )
}

export function ActivityArea({ data, xKey, yKey = 'deals', height = 260 }: { data: Record<string, any>[]; xKey: string; yKey?: string; height?: number }) {
  return (
    <Gate height={height}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
          <defs><linearGradient id="act" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#1d6f7a" stopOpacity={0.28} /><stop offset="100%" stopColor="#1d6f7a" stopOpacity={0.02} /></linearGradient></defs>
          <CartesianGrid strokeDasharray="2 4" stroke="#dbe1ea" vertical={false} />
          <XAxis dataKey={xKey} tick={AXIS} axisLine={{ stroke: '#dbe1ea' }} tickLine={false} />
          <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} width={28} />
          <Tooltip contentStyle={TIP} />
          <Area type="monotone" dataKey={yKey} stroke="#1d6f7a" strokeWidth={2} fill="url(#act)" animationDuration={1100} animationEasing="ease-out" />
        </AreaChart>
      </ResponsiveContainer>
    </Gate>
  )
}
