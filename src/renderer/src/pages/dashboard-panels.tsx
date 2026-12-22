import { AlertTriangle, ArrowUpRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import type { LogLine, Metrics, Snapshot } from '../../../shared/types'
import { Metric, Notice, Panel } from '../components/common'
import { Button } from '../components/ui/button'
import { useResource } from '../hooks/use-resource'
import { bytes, date, duration, isNil } from '../lib/utils'
import { perform } from '../stores/app'

interface MetricView {
  value: string
  unit: string
  caption: string
}

function playersMetric(metric: Metrics | undefined): MetricView {
  const players = metric?.players

  if (isNil(players)) return { value: '—', unit: '', caption: 'Нет данных' }
  const maxPlayers = metric?.maxPlayers

  return {
    value: players.toString(),
    unit: maxPlayers ? `/ ${maxPlayers}` : '',
    caption: 'Steam Server Query',
  }
}

function cpuMetric(cpu: number | null | undefined): MetricView {
  if (isNil(cpu)) return { value: '—', unit: '', caption: 'Доля общей мощности CPU' }

  return { value: cpu.toFixed(1), unit: '%', caption: 'Доля общей мощности CPU' }
}

export function DashboardMetrics({
  snapshot,
  metric,
}: {
  snapshot: Snapshot
  metric: Metrics | undefined
}): React.JSX.Element {
  const { t } = useTranslation()
  const players = playersMetric(metric)
  const cpu = cpuMetric(metric?.cpu)

  return (
    <div className="metrics-grid">
      <Metric title={t('Игроки онлайн')} value={players.value} unit={players.unit}>
        {t(players.caption)}
      </Metric>
      <Metric title={t('CPU процесса')} value={cpu.value} unit={cpu.unit}>
        {t(cpu.caption)}
      </Metric>
      <Metric title={t('Память процесса')} value={bytes(metric?.memory)}>
        {t('Физическая память · working set')}
      </Metric>
      <Metric title={t('Время работы')} value={duration(metric?.uptime)}>
        {snapshot.server.pid ? `PID ${snapshot.server.pid}` : t('Процесс не запущен')}
      </Metric>
    </div>
  )
}

function ServerLogPanel({ logs }: { logs: LogLine[] }): React.JSX.Element {
  const { t } = useTranslation()
  const recent = logs.slice(-8)

  return (
    <Panel
      title={t('Журнал сервера')}
      actions={
        <Link className="micro" to="/console">
          {t('Консоль')} <ArrowUpRight size={13} />
        </Link>
      }
    >
      <div className="mini-console">
        {recent.length > 0 ? (
          recent.map((line) => (
            <div key={line.id}>
              <time>{new Date(line.time).toLocaleTimeString()}</time>
              <span className={`log-${line.level}`}>{line.text}</span>
            </div>
          ))
        ) : (
          <p>{t('Журнал пока пуст')}</p>
        )}
      </div>
    </Panel>
  )
}

function LatestBackupPanel(): React.JSX.Element {
  const { data: backups } = useResource(window.api.backups.list)
  const { t } = useTranslation()
  const latest = backups?.[0]

  return (
    <Panel title={t('Последняя копия')} label="RECOVERY">
      <div className="backup-summary">
        {latest ? (
          <>
            <span className="backup-date">{date(latest.createdAt)}</span>
            <div className="row between">
              <span className="muted">{latest.worldName}</span>
              <code>{bytes(latest.archiveSize)}</code>
            </div>
          </>
        ) : (
          <p className="muted">{t('Копий пока нет')}</p>
        )}
        <p className="muted small">
          {t('Согласованная резервная копия создаётся только при остановленном сервере.')}
        </p>
        <Button asChild variant="secondary" size="sm">
          <Link to="/backups">
            {t('Резервные копии')}
            <ArrowUpRight size={13} />
          </Link>
        </Button>
      </div>
    </Panel>
  )
}

export function EventsPanel({ logs }: { logs: LogLine[] }): React.JSX.Element {
  const { t } = useTranslation()
  const events = logs
    .filter((line) => line.source === 'app')
    .slice(-4)
    .reverse()

  return (
    <Panel title={t('Последние события')} label="SYSTEM EVENTS">
      {events.length > 0 ? (
        <div className="events">
          {events.map((line) => (
            <div key={line.id}>
              <i className={`event-dot log-${line.level}`} />
              <span>{line.text}</span>
              <time className="mono muted">{new Date(line.time).toLocaleTimeString()}</time>
            </div>
          ))}
        </div>
      ) : (
        <div className="muted small">{t('Системных событий пока нет.')}</div>
      )}
    </Panel>
  )
}

export function EmergencyPanel(): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <details className="danger-details">
      <summary>
        <AlertTriangle size={15} />
        {t('Аварийное управление процессом')}
      </summary>
      <Notice danger>
        {t(
          'Принудительное завершение (Process.Kill) не гарантирует сохранение мира. Сначала выполните Force World Save в игре (ESC → Player Management → Admin).',
        )}
        <Button
          variant="danger"
          onClick={() => {
            void perform(() => window.api.server.forceStop(true))
          }}
        >
          {t('Принудительно завершить')}
        </Button>
      </Notice>
    </details>
  )
}

export function DashboardLower({ logs }: { logs: LogLine[] }): React.JSX.Element {
  return (
    <div className="two-columns dashboard-lower">
      <ServerLogPanel logs={logs} />
      <LatestBackupPanel />
    </div>
  )
}
