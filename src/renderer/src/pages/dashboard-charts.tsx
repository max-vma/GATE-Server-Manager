import { Cpu, HardDrive, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts'

import type { Metrics } from '../../../shared/types'
import { Panel } from '../components/common'

interface ChartPoint extends Metrics {
  memoryMiB: number | null
  timeLabel: string
}

interface ChartDefinition {
  key: 'cpu' | 'memoryMiB'
  source: 'cpu' | 'memory'
  title: string
  icon: LucideIcon
  color: string
  unit: string
}

function chartData(history: Metrics[]): ChartPoint[] {
  return history.map((metric) => ({
    ...metric,
    memoryMiB: metric.memory === null ? null : metric.memory / 1024 ** 2,
    timeLabel: new Date(metric.time).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
  }))
}

function hasValues(history: Metrics[], source: 'cpu' | 'memory'): boolean {
  return history.some((metric) => metric[source] !== null)
}

function ProcessChart({
  item,
  chart,
}: {
  item: ChartDefinition
  chart: ChartPoint[]
}): React.JSX.Element {
  return (
    <ResponsiveContainer width="100%" height={180}>
      <AreaChart data={chart} margin={{ left: -20, right: 12, top: 10, bottom: 0 }}>
        <CartesianGrid stroke="#293238" strokeDasharray="3 5" vertical={false} />
        <XAxis
          dataKey="timeLabel"
          minTickGap={50}
          tick={{ fill: '#74818A', fontSize: 10 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis tick={{ fill: '#74818A', fontSize: 10 }} axisLine={false} tickLine={false} />
        <ChartTooltip
          contentStyle={{
            background: '#20282D',
            border: '1px solid #303A40',
            borderRadius: 6,
          }}
          formatter={(value) => [`${Number(value).toFixed(1)} ${item.unit}`, item.title]}
        />
        <Area
          type="monotone"
          dataKey={item.key}
          stroke={item.color}
          fill={item.color}
          fillOpacity={0.07}
          strokeWidth={1.7}
          isAnimationActive={false}
          connectNulls={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export function ProcessCharts({ history }: { history: Metrics[] }): React.JSX.Element {
  const { t } = useTranslation()
  const chart = chartData(history)
  const items: ChartDefinition[] = [
    {
      key: 'cpu',
      source: 'cpu',
      title: t('CPU процесса'),
      icon: Cpu,
      color: '#E7A94B',
      unit: '%',
    },
    {
      key: 'memoryMiB',
      source: 'memory',
      title: t('Память процесса'),
      icon: HardDrive,
      color: '#71B4AC',
      unit: 'MiB',
    },
  ]

  return (
    <div className="two-columns">
      {items.map((item) => (
        <Panel key={item.key} title={item.title} label="LIVE / 180 SAMPLES">
          <div className="chart-area">
            {hasValues(history, item.source) ? (
              <ProcessChart item={item} chart={chart} />
            ) : (
              <div className="chart-empty">
                <item.icon size={22} />
                <span>{t('Нет данных')}</span>
                <small>{t('Телеметрия появится после запуска процесса')}</small>
              </div>
            )}
          </div>
        </Panel>
      ))}
    </div>
  )
}
