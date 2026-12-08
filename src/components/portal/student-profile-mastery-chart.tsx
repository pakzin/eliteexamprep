'use client'

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

export interface MasteryOverTimePoint {
  /** Week label, already formatted with formatDate (e.g. "5 Apr 2027"). */
  week: string
  /** Accuracy of attempts in that week, 0–100. */
  accuracy: number
  /** Recency-weighted mastery over all attempts up to that week, 0–100, or null when there were no attempts yet. */
  mastery: number | null
  attempts: number
}

/** Weekly accuracy + cumulative mastery over time for one student. Points are pre-aggregated on the server. */
export function StudentProfileMasteryChart({ points }: { points: MasteryOverTimePoint[] }) {
  return (
    <div>
      {/* Text alternative: the chart's data as a list, so the trend is
          available without seeing the lines (colour + dash alone
          must not be the only way to read it). */}
      <ul className="sr-only">
        {points.map((point) => (
          <li key={point.week}>
            Week of {point.week}: weekly accuracy {point.accuracy}%, cumulative mastery{' '}
            {point.mastery === null ? 'no data yet' : `${point.mastery}%`}, {point.attempts} attempts.
          </li>
        ))}
      </ul>
      <div className="h-[280px] w-full" role="img" aria-label={`Mastery over time chart with ${points.length} weeks of data`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
          <XAxis dataKey="week" tick={{ fontSize: 12 }} interval="preserveStartEnd" />
          <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} tickFormatter={(value) => `${value}%`} width={48} />
          <Tooltip
            formatter={(value, name) => [
              typeof value === 'number' ? `${value}%` : '—',
              name === 'accuracy' ? 'Weekly accuracy' : 'Mastery (cumulative)',
            ]}
            labelFormatter={(label) => `Week of ${label}`}
          />
          <Line
            type="monotone"
            dataKey="accuracy"
            name="accuracy"
            stroke="#6366f1"
            strokeWidth={2}
            dot={{ r: 3 }}
            connectNulls
          />
          <Line
            type="monotone"
            dataKey="mastery"
            name="mastery"
            stroke="#059669"
            strokeWidth={2}
            // Dashed, so the two series differ by pattern as well as colour.
            strokeDasharray="6 3"
            dot={{ r: 3 }}
            connectNulls
          />
        </LineChart>
      </ResponsiveContainer>
      </div>
    </div>
  )
}
