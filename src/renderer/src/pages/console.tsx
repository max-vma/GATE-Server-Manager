import { Copy, Download, Maximize2, Minimize2, Search, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import type { LogLine } from '../../../shared/types'
import { Empty, PageTitle } from '../components/common'
import { Button } from '../components/ui/button'
import { perform, useAppStore } from '../stores/app'

function filterLogs(logs: LogLine[], search: string, level: string, clearAt: number): LogLine[] {
  const query = search.toLowerCase()

  return logs
    .filter(
      (line) =>
        line.id > clearAt &&
        (level === 'ALL' || line.level === level) &&
        line.text.toLowerCase().includes(query),
    )
    .slice(-1000)
}

function ConsoleHeader({
  full,
  onToggleFull,
}: {
  full: boolean
  onToggleFull: () => void
}): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <PageTitle
      eyebrow="OPERATIONS / LIVE LOG"
      title={t('Консоль')}
      description={t('Файлы Unreal и события приложения. Последние 5 000 строк в памяти.')}
      actions={
        <>
          <Button
            variant="secondary"
            onClick={() => {
              void perform(() => window.api.logs.export(), false)
            }}
          >
            <Download size={15} />
            {t('Экспорт')}
          </Button>
          <Button
            variant="secondary"
            size="icon"
            aria-label={t(full ? 'Выйти из полного экрана' : 'Полный экран')}
            onClick={onToggleFull}
          >
            {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </Button>
        </>
      }
    />
  )
}

interface ConsoleToolbarProps {
  search: string
  onSearch: (value: string) => void
  level: string
  onLevel: (value: string) => void
  auto: boolean
  onAuto: (value: boolean) => void
  lines: LogLine[]
  onClear: () => void
}

function ConsoleToolbar({
  search,
  onSearch,
  level,
  onLevel,
  auto,
  onAuto,
  lines,
  onClear,
}: ConsoleToolbarProps): React.JSX.Element {
  const { t } = useTranslation()

  function copyLogs(): void {
    const text = lines.map((line) => `${line.time} [${line.level}] ${line.text}`).join('\n')

    void navigator.clipboard.writeText(text).then(() => toast.success(t('Скопировано')))
  }

  return (
    <div className="console-toolbar">
      <div className="search-input">
        <Search size={15} />
        <input
          placeholder={t('Найти в журнале…')}
          aria-label={t('Найти в журнале…')}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
      </div>
      <select
        aria-label={t('Все уровни')}
        value={level}
        onChange={(event) => onLevel(event.target.value)}
      >
        <option value="ALL">{t('Все уровни')}</option>
        {['INFO', 'WARNING', 'ERROR', 'DEBUG', 'SYSTEM'].map((entry) => (
          <option key={entry}>{entry}</option>
        ))}
      </select>
      <label className="check-field">
        <input type="checkbox" checked={auto} onChange={(event) => onAuto(event.target.checked)} />
        {t('Автопрокрутка')}
      </label>
      <Button variant="ghost" size="icon" aria-label={t('Копировать')} onClick={copyLogs}>
        <Copy size={16} />
      </Button>
      <Button variant="ghost" size="icon" aria-label={t('Очистить экран')} onClick={onClear}>
        <Trash2 size={16} />
      </Button>
    </div>
  )
}

function ConsoleLines({
  lines,
  auto,
  logs,
}: {
  lines: LogLine[]
  auto: boolean
  logs: LogLine[]
}): React.JSX.Element {
  const { t } = useTranslation()
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (auto) bottom.current?.scrollIntoView({ block: 'end' })
  }, [logs, auto])

  return (
    <div className="console-lines" role="log" aria-live="off">
      {lines.length > 0 ? (
        lines.map((line) => (
          <div className="log-line" key={line.id}>
            <time>{new Date(line.time).toLocaleTimeString()}</time>
            <span className={`log-level log-${line.level}`}>{line.level}</span>
            <span className={`log-text log-${line.level}`}>{line.text}</span>
          </div>
        ))
      ) : (
        <Empty title={t('Журнал пока пуст')}>
          {t('Логи появятся после установки или запуска сервера.')}
        </Empty>
      )}
      <div ref={bottom} />
    </div>
  )
}

function ConsoleFooter({
  visible,
  buffered,
}: {
  visible: number
  buffered: number
}): React.JSX.Element {
  return (
    <div className="console-footer mono">
      <span>
        <i className="tiny-dot" /> BATCH STREAM / 250 MS
      </span>
      <span>
        {visible} / 1000 VISIBLE · {buffered} BUFFERED
      </span>
      <span>UTF-8</span>
    </div>
  )
}

export function ConsolePage(): React.JSX.Element {
  const logs = useAppStore((s) => s.logs)
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [level, setLevel] = useState('ALL')
  const [auto, setAuto] = useState(true)
  const [clearAt, setClearAt] = useState(0)
  const [full, setFull] = useState(false)
  const lines = filterLogs(logs, search, level, clearAt)

  function clear(): void {
    setClearAt(logs.at(-1)?.id ?? 0)
  }

  return (
    <div className={`console-page ${full ? 'console-full' : ''}`}>
      <ConsoleHeader full={full} onToggleFull={() => setFull(!full)} />
      <div className="console-shell">
        <ConsoleToolbar
          search={search}
          onSearch={setSearch}
          level={level}
          onLevel={setLevel}
          auto={auto}
          onAuto={setAuto}
          lines={lines}
          onClear={clear}
        />
        <ConsoleLines lines={lines} auto={auto} logs={logs} />
        <ConsoleFooter visible={lines.length} buffered={logs.length} />
      </div>
      <p className="muted small">
        {t('Ввод команд недоступен: официальный RCON или stdin-интерфейс не подтверждён.')}
      </p>
    </div>
  )
}
