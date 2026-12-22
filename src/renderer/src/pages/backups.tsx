import { Archive, Download, FolderOpen, Plus, RefreshCw, RotateCcw, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { Settings } from '../../../shared/schemas'
import { type BackupInfo, isServerActive } from '../../../shared/types'
import { Empty, Loading, Notice, PageTitle, Panel } from '../components/common'
import { Button } from '../components/ui/button'
import { useResource } from '../hooks/use-resource'
import { useSnapshot } from '../hooks/use-snapshot'
import { bytes, date } from '../lib/utils'
import { perform, useAppStore } from '../stores/app'

const REASONS = {
  manual: 'Вручную',
  scheduled: 'По расписанию',
  update: 'Перед обновлением',
  restore: 'Перед восстановлением',
} as const

interface ReloadProps {
  reload: () => Promise<void>
}

function BackupsHeader({
  blocked,
  directory,
  reload,
}: {
  blocked: boolean
  directory: string | null
} & ReloadProps): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <PageTitle
      eyebrow="CONFIGURATION / RECOVERY"
      title={t('Резервные копии')}
      description={t('Полная копия Saved с manifest.json и проверкой CRC.')}
      actions={
        <>
          <Button
            variant="secondary"
            onClick={() => {
              void reload()
            }}
          >
            <RefreshCw size={15} />
            {t('Обновить')}
          </Button>
          <Button
            disabled={blocked || !directory}
            onClick={() => {
              void perform(() => window.api.backups.create()).then(() => reload())
            }}
          >
            <Plus size={16} />
            {t('Создать копию')}
          </Button>
        </>
      }
    />
  )
}

function BackupStrip({
  backups,
  settings,
}: {
  backups: BackupInfo[] | null
  settings: Settings
}): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="backup-strip">
      <div>
        <Archive size={21} />
        <strong>{backups?.length ?? 0}</strong>
        <span>{t('Резервные копии')}</span>
      </div>
      <div>
        <strong className="mono">
          {bytes(backups?.reduce((sum, b) => sum + b.archiveSize, 0))}
        </strong>
        <span>{t('Занято на диске')}</span>
      </div>
      <div>
        <strong>
          {settings.backupEnabled ? `${settings.backupIntervalMinutes} min` : t('Выключено')}
        </strong>
        <span>{t('Плановые резервные копии')}</span>
      </div>
    </div>
  )
}

interface BackupsContentProps extends ReloadProps {
  data: BackupInfo[] | null
  loading: boolean
  blocked: boolean
  busy: boolean
  directory: string | null
}

function BackupsContent({
  data,
  loading,
  blocked,
  busy,
  directory,
  reload,
}: BackupsContentProps): React.JSX.Element {
  const { t } = useTranslation()

  if (loading) return <Loading />

  if (!data?.length) {
    return (
      <Empty title={t('Копий пока нет')}>
        {t('Создайте первую точку восстановления после появления сохранений.')}
      </Empty>
    )
  }

  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>{t('Дата')}</th>
            <th>{t('Мир')}</th>
            <th>{t('Причина')}</th>
            <th>{t('Размер')}</th>
            <th>{t('Действия')}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((backup) => (
            <BackupRow
              key={backup.id}
              backup={backup}
              blocked={blocked}
              busy={busy}
              directory={directory}
              reload={reload}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}

interface BackupRowProps extends ReloadProps {
  backup: BackupInfo
  blocked: boolean
  busy: boolean
  directory: string | null
}

function BackupRow({
  backup,
  blocked,
  busy,
  directory,
  reload,
}: BackupRowProps): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <tr>
      <td>
        <strong>{date(backup.createdAt)}</strong>
        <small className="mono muted">{backup.id.slice(0, 8)}</small>
      </td>
      <td>{backup.worldName ?? '—'}</td>
      <td>
        <span className="neutral-tag">{t(REASONS[backup.reason])}</span>
      </td>
      <td className="mono">{bytes(backup.archiveSize)}</td>
      <td>
        <div className="actions">
          <Button
            variant="secondary"
            size="sm"
            disabled={blocked || !directory}
            onClick={() => {
              void perform(() => window.api.backups.restore(backup.id)).then(() => reload())
            }}
          >
            <RotateCcw size={14} />
            {t('Восстановить')}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('Экспорт')}
            disabled={busy}
            onClick={() => {
              void perform(() => window.api.backups.export(backup.id), false)
            }}
          >
            <Download size={15} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('Удалить')}
            disabled={busy}
            onClick={() => {
              void perform(() => window.api.backups.delete(backup.id)).then(() => reload())
            }}
          >
            <Trash2 size={15} />
          </Button>
        </div>
      </td>
    </tr>
  )
}

export function BackupsPage(): React.JSX.Element {
  const { data, loading, reload } = useResource(window.api.backups.list)
  const snapshot = useSnapshot()
  const busy = useAppStore((s) => s.busy)
  const { t } = useTranslation()
  const blocked = busy > 0 || isServerActive(snapshot.server.status)

  return (
    <>
      <BackupsHeader
        blocked={blocked}
        directory={snapshot.installation.directory}
        reload={reload}
      />
      <BackupStrip backups={data} settings={snapshot.settings} />
      <Notice>
        {t(
          'Копии создаются только при остановленном сервере. Плановая копия работающего мира пропускается с записью в журнал. Перед восстановлением автоматически сохраняются текущие данные.',
        )}
      </Notice>
      <Panel title={t('Архивы')} label={`${snapshot.settings.backupRetention} RETENTION`}>
        <BackupsContent
          data={data}
          loading={loading}
          blocked={blocked}
          busy={busy > 0}
          directory={snapshot.installation.directory}
          reload={reload}
        />
      </Panel>
      <div className="storage-path">
        <FolderOpen size={15} />
        <code>{snapshot.app.backupDirectory}</code>
      </div>
    </>
  )
}
