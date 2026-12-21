import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
export type Point = { name: string; value: number }
export default function Chart({ points, label }: { points: Point[]; label: string }) {
  return (
    <div className="plot" aria-label={label}>
      <ResponsiveContainer
        width="100%"
        height={165}
        minWidth={1}
        initialDimension={{ width: 400, height: 165 }}
      >
        <AreaChart data={points} margin={{ left: 2, right: 12, top: 8, bottom: 0 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis
            dataKey="name"
            stroke="var(--muted)"
            tickLine={false}
            axisLine={false}
            fontSize={11}
            minTickGap={16}
          />
          <YAxis
            allowDecimals={!points.every((p) => Number.isInteger(p.value))}
            width={42}
            fontSize={11}
            stroke="var(--muted)"
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              background: 'var(--paper)',
              borderColor: 'var(--edge)',
              borderRadius: 8,
              color: 'var(--ink)',
            }}
          />
          <Area
            type="linear"
            isAnimationActive={false}
            name={label}
            dataKey="value"
            stroke="var(--accent)"
            fill="var(--accent)"
            fillOpacity={0.1}
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
