import { Download, FolderOpen, LoaderCircle, RefreshCw, ShieldCheck, Terminal } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { InstallationInfo, InstallProgress, ServerStatus } from '../../../shared/types'
import { isServerActive } from '../../../shared/types'
import { Empty, Notice, PageTitle, Panel, Status } from '../components/common'
import { Button } from '../components/ui/button'
import { useSnapshot } from '../hooks/use-snapshot'
import { bytes, date } from '../lib/utils'
import { perform, useAppStore } from '../stores/app'

function percentLabel(percent: number | undefined, active: boolean): string {
  if (percent !== undefined) return `${percent.toFixed(1)}%`

  return active ? '…' : '—'
}

export function InstallationProgress(): React.JSX.Element {
  const snapshot = useSnapshot()
  const progress = snapshot.progress
  const lines = useAppStore((s) => s.logs)
    .filter((line) => line.source === 'installation')
    .slice(-300)
  const { t } = useTranslation()

  return (
    <div className="install-progress">
      <div className="row between">
        <strong>
          {progress.active ? <LoaderCircle size={17} className="spin" /> : null}
          {progress.stage}
        </strong>
        <span className="mono">{percentLabel(progress.percent, progress.active)}</span>
      </div>
      {progress.active ? <progress max={100} value={progress.percent} /> : null}
      {progress.bytesPerSecond !== undefined && progress.active ? (
        <small className="mono muted">{bytes(progress.bytesPerSecond)}/s</small>
      ) : null}
      {progress.error ? <Notice danger>{progress.error}</Notice> : null}
      <details className="install-log">
        <summary>
          <Terminal size={15} />
          {t('Журнал установки')}
          <span className="micro">{lines.length}</span>
        </summary>
        <pre>{lines.map((line) => line.text).join('\n') || t('Журнал пока пуст')}</pre>
      </details>
      {progress.active ? (
        <Button
          variant="secondary"
          onClick={() => {
            void perform(() => window.api.installation.cancel(), false)
          }}
        >
          {t('Отмена')}
        </Button>
      ) : null}
    </div>
  )
}

function InstallationHeader({
  busy,
  active,
}: {
  busy: number
  active: boolean
}): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <PageTitle
      eyebrow="SYSTEM / DEPLOYMENT"
      title={t('Установка и обновления')}
      description={t('Официальные файлы Steam. Локальная установка без учётной записи.')}
      actions={
        <Button
          variant="secondary"
          disabled={busy > 0 || active}
          onClick={() => {
            void perform(() => window.api.installation.detectExistingServer())
          }}
        >
          <FolderOpen size={16} />
          {t('Подключить существующий сервер')}
        </Button>
      }
    />
  )
}

function InstallInfoGrid({ info }: { info: InstallationInfo }): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="info-grid">
      <div>
        <span>SteamCMD</span>
        <strong>{info.steamcmd ? t('Установлен') : t('Будет загружен')}</strong>
      </div>
      <div>
        <span>Steam Build ID</span>
        <strong className="mono">{info.buildId ?? '—'}</strong>
      </div>
      <div>
        <span>{t('Размер установки')}</span>
        <strong className="mono">{bytes(info.sizeBytes)}</strong>
      </div>
      <div>
        <span>{t('Свободное место')}</span>
        <strong className="mono">{bytes(info.freeBytes)}</strong>
      </div>
    </div>
  )
}

interface InstallActionsProps {
  info: InstallationInfo
  busy: number
  active: boolean
}

function InstallActions({ info, busy, active }: InstallActionsProps): React.JSX.Element {
  const { t } = useTranslation()
  const blocked = busy > 0 || active

  if (!info.installed) {
    return (
      <div className="actions">
        <Button
          disabled={!info.directory || busy > 0}
          onClick={() => {
            void perform(() => window.api.installation.install())
          }}
        >
          <Download size={16} />
          {t('Установить сервер')}
        </Button>
      </div>
    )
  }

  return (
    <div className="actions">
      <Button
        disabled={blocked}
        onClick={() => {
          void perform(() => window.api.installation.update())
        }}
      >
        <RefreshCw size={16} />
        {t('Обновить сервер')}
      </Button>
      <Button
        variant="secondary"
        disabled={blocked}
        onClick={() => {
          void perform(() => window.api.installation.validate())
        }}
      >
        <ShieldCheck size={16} />
        {t('Проверить файлы')}
      </Button>
      <Button
        variant="ghost"
        onClick={() => {
          void perform(() => window.api.installation.openDirectory(), false)
        }}
      >
        {t('Открыть папку')}
      </Button>
    </div>
  )
}

function ServerInstallPanel({
  info,
  status,
  busy,
  active,
}: {
  info: InstallationInfo
  status: ServerStatus
  busy: number
  active: boolean
}): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <Panel title="Abiotic Factor Dedicated Server" label="APP 2857200">
      <div className="row between">
        <span className="micro">STEAMCMD / WINDOWS X64</span>
        <Status status={status} />
      </div>
      <div className="install-path">
        <span>{t('Путь установки')}</span>
        <code>{info.directory ?? t('Папка не выбрана')}</code>
        <Button
          variant="secondary"
          disabled={busy > 0 || active}
          onClick={() => {
            void perform(() => window.api.installation.selectDirectory())
          }}
        >
          <FolderOpen size={16} />
          {t('Выбрать папку')}
        </Button>
      </div>
      <InstallInfoGrid info={info} />
      {info.updatedAt ? (
        <p className="muted">
          {t('Последняя успешная операция')}: {date(info.updatedAt)}
        </p>
      ) : null}
      <InstallActions info={info} busy={busy} active={active} />
    </Panel>
  )
}

function InstallationStatus({
  info,
  progress,
}: {
  info: InstallationInfo
  progress: InstallProgress
}): React.JSX.Element | null {
  const { t } = useTranslation()
  const visible = progress.active || Boolean(progress.error) || progress.percent === 100

  if (visible) {
    return (
      <Panel title={t('Установка')}>
        <InstallationProgress />
      </Panel>
    )
  }

  if (info.directory) return null

  return (
    <Empty title={t('Начните с выбора папки')}>
      {t('Рекомендуется отдельная директория вне Program Files.')}
    </Empty>
  )
}

export function InstallationPage(): React.JSX.Element {
  const snapshot = useSnapshot()
  const busy = useAppStore((s) => s.busy)
  const { t } = useTranslation()
  const info = snapshot.installation
  const active = isServerActive(snapshot.server.status)

  return (
    <>
      <InstallationHeader busy={busy} active={active} />
      <ServerInstallPanel info={info} status={snapshot.server.status} busy={busy} active={active} />
      <InstallationStatus info={info} progress={snapshot.progress} />
      <Notice>
        {t(
          'Обновление и проверка файлов выполняются только при остановленном сервере. Если Saved существует, сначала создаётся резервная копия.',
        )}
      </Notice>
    </>
  )
}
