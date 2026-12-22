import { Archive, Check, Copy, Download, FolderOpen, RefreshCw, Trash2, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { ServerConfig } from '../../../shared/schemas'
import { isServerActive, type WorldInfo } from '../../../shared/types'
import { Empty, Loading, Notice, PageTitle, Panel } from '../components/common'
import { Button } from '../components/ui/button'
import { Tooltip } from '../components/ui/tooltip'
import { useResource } from '../hooks/use-resource'
import { useSnapshot } from '../hooks/use-snapshot'
import { bytes, date } from '../lib/utils'
import { perform, useAppStore } from '../stores/app'

export function WorldsPage(): React.JSX.Element {
  const snapshot = useSnapshot()
  const { t } = useTranslation()

  if (!snapshot.installation.directory) return <Empty title={t('Сервер не установлен')} />

  return <WorldsList />
}

interface ReloadProps {
  reload: () => Promise<void>
}

function WorldsActions({
  blocked,
  reload,
}: {
  blocked: boolean
} & ReloadProps): React.JSX.Element {
  const { t } = useTranslation()

  return (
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
        disabled={blocked}
        onClick={() => {
          void perform(() => window.api.worlds.import()).then(() => reload())
        }}
      >
        <Upload size={15} />
        {t('Импорт')}
      </Button>
    </>
  )
}

function WorldsList(): React.JSX.Element {
  const { data, loading, reload } = useResource(window.api.worlds.list)
  const snapshot = useSnapshot()
  const busy = useAppStore((s) => s.busy)
  const { t } = useTranslation()
  const blocked = busy > 0 || isServerActive(snapshot.server.status)

  return (
    <>
      <PageTitle
        eyebrow="CONFIGURATION / WORLD STORAGE"
        title={t('Сохранения')}
        description={t('Миры Steam. Каждый мир хранится в отдельной папке.')}
        actions={<WorldsActions blocked={blocked} reload={reload} />}
      />
      <Notice>
        {t(
          'Импортируйте ZIP одного Steam-мира с файлами .sav. Сохранения Xbox, PS5 и Gamepass не поддерживаются. Экспорт и изменение требуют остановки сервера.',
        )}
      </Notice>
      <WorldsContent
        data={data}
        loading={loading}
        blocked={blocked}
        config={snapshot.config}
        reload={reload}
      />
    </>
  )
}

interface WorldsContentProps extends ReloadProps {
  data: WorldInfo[] | null
  loading: boolean
  blocked: boolean
  config: ServerConfig
}

function WorldsContent({
  data,
  loading,
  blocked,
  config,
  reload,
}: WorldsContentProps): React.JSX.Element {
  const { t } = useTranslation()

  if (loading) return <Loading />

  if (!data?.length) {
    return (
      <Empty title={t('Миров пока нет')}>
        {t('Мир создаётся при первом запуске сервера. Можно также импортировать сохранение.')}
      </Empty>
    )
  }

  return (
    <div className="world-grid">
      {data.map((world) => (
        <WorldCard key={world.id} world={world} config={config} blocked={blocked} reload={reload} />
      ))}
    </div>
  )
}

interface WorldCardProps extends ReloadProps {
  world: WorldInfo
  config: ServerConfig
  blocked: boolean
}

function WorldCard({ world, config, blocked, reload }: WorldCardProps): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <Panel>
      <div className="row between">
        <div className="world-icon">
          <Archive size={23} />
        </div>
        {world.active ? (
          <span className="tag">
            <Check size={12} />
            {t('Активный мир')}
          </span>
        ) : null}
      </div>
      <h2>{world.id}</h2>
      <div className="world-meta">
        <code>{bytes(world.size)}</code>
        <span>{date(world.modifiedAt)}</span>
      </div>
      <WorldActions world={world} blocked={blocked} reload={reload} />
      {world.active ? null : (
        <Button
          className="world-activate"
          variant="ghost"
          size="sm"
          disabled={blocked}
          onClick={() => {
            void perform(() => window.api.configuration.save({ ...config, world: world.id })).then(
              () => reload(),
            )
          }}
        >
          {t('Сделать активным')} →
        </Button>
      )}
    </Panel>
  )
}

interface WorldActionsProps extends ReloadProps {
  world: WorldInfo
  blocked: boolean
}

function WorldActions({ world, blocked, reload }: WorldActionsProps): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="actions wrap">
      <Button
        variant="secondary"
        size="sm"
        onClick={() => {
          void perform(() => window.api.worlds.open(world.id), false)
        }}
      >
        <FolderOpen size={14} />
        {t('Открыть папку')}
      </Button>
      <Tooltip text={t('Экспорт')}>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('Экспорт')}
          disabled={blocked}
          onClick={() => {
            void perform(() => window.api.worlds.export(world.id), false)
          }}
        >
          <Download size={16} />
        </Button>
      </Tooltip>
      <Tooltip text={t('Копия мира')}>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('Копия мира')}
          disabled={blocked}
          onClick={() => {
            void perform(() => window.api.worlds.copy(world.id)).then(() => reload())
          }}
        >
          <Copy size={16} />
        </Button>
      </Tooltip>
      <Tooltip text={t('Удалить')}>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('Удалить')}
          disabled={blocked || world.active}
          onClick={() => {
            void perform(() => window.api.worlds.delete(world.id)).then(() => reload())
          }}
        >
          <Trash2 size={16} />
        </Button>
      </Tooltip>
    </div>
  )
}
