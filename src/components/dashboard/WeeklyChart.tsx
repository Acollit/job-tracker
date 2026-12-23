import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { WeeklyPoint } from '../../types'
import { formatCount, formatWeekLabel } from '../../lib/format'

interface WeeklyChartProps {
  weekly: WeeklyPoint[]
}

/**
 * Столбчатый график активности по неделям (Recharts).
 * Для скринридеров — роль img с текстовым описанием всех значений.
 */
export function WeeklyChart({ weekly }: WeeklyChartProps) {
  const data = weekly.map((point) => ({ ...point, label: formatWeekLabel(point.weekStart) }))
  const total = weekly.reduce((sum, point) => sum + point.count, 0)
  const summary = `Активность по неделям: ${data.map((point) => `${point.label} — ${point.count}`).join('; ')}. Всего ${total}.`

  return (
    <div role="img" aria-label={summary} className="h-60 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: -16, bottom: 0 }} barCategoryGap="26%">
          <CartesianGrid vertical={false} stroke="#e2e8f0" strokeDasharray="3 3" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: '#64748b' }}
            interval="preserveStartEnd"
            minTickGap={12}
          />
          <YAxis
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: '#64748b' }}
            width={40}
          />
          <Tooltip
            cursor={{ fill: 'rgba(99, 102, 241, 0.08)' }}
            contentStyle={{
              borderRadius: 12,
              border: '1px solid #e2e8f0',
              fontSize: 12,
              boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
            }}
            formatter={(value) => [formatCount(Number(value), ['отклик', 'отклика', 'откликов']), 'Отклики']}
            labelFormatter={(label) => `Неделя с ${String(label)}`}
          />
          <Bar dataKey="count" name="Отклики" fill="#6366f1" radius={[6, 6, 0, 0]} maxBarSize={44} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
