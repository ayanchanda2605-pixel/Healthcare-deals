import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

const AXIS = { fontSize: 12, fill: '#566176' }

export function SimpleBar({ data, xKey, yKey = 'deals', height = 240, horizontal = false }:
  { data: Record<string, any>[]; xKey: string; yKey?: string; height?: number; horizontal?: boolean }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ left: 0, right: 8, top: 4 }}>
        <CartesianGrid strokeDasharray="2 4" stroke="#d8dee6" vertical={!horizontal} horizontal={horizontal ? false : true} />
        {horizontal ? (
          <>
            <XAxis type="number" allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey={xKey} tick={AXIS} width={150} axisLine={false} tickLine={false} />
          </>
        ) : (
          <>
            <XAxis dataKey={xKey} tick={AXIS} axisLine={{ stroke: '#d8dee6' }} tickLine={false} />
            <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} width={28} />
          </>
        )}
        <Tooltip cursor={{ fill: '#e1f0ef' }} contentStyle={{ border: '1px solid #d8dee6', borderRadius: 6, fontSize: 13 }} />
        <Bar dataKey={yKey} fill="#0b6e6e" radius={horizontal ? [0, 2, 2, 0] : [2, 2, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ResponsiveContainer>
  )
}
