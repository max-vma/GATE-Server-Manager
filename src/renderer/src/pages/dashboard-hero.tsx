import { Copy, Play, RotateCw, Square } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { isServerActive, type NetworkInfo, type Snapshot } from '../../../shared/types'
import { api } from '../client'
import { Status } from '../components/common'
import { Button } from '../components/ui/button'
import { Tooltip } from '../components/ui/tooltip'
import { useSnapshot } from '../hooks/use-snapshot'
import { lanAddress, mappedExternalAddress } from '../lib/network-addresses'
import { perform, useAppStore } from '../stores/app'
import { ServerGlyph } from './dashboard-glyph'

function ServerControls(): React.JSX.Element {
  const snapshot = useSnapshot()
  const busy = useAppStore((s) => s.busy)
  const { t } = useTranslation()
  const active = isServerActive(snapshot.server.status)

  return (
    <div className="actions">
      <Button
        disabled={
          !snapshot.installation.installed || active || busy > 0 || snapshot.progress.active
        }
        onClick={() => {
          void perform(() => api.server.start())
        }}
      >
        <Play size={15} fill="currentColor" />
        {t('Запустить')}
      </Button>
      <Tooltip
        text={t(
          'Сначала сохраните мир в игре. После подтверждения сервер будет завершён принудительно.',
        )}
      >
        <Button
          variant="secondary"
          disabled={!active || busy > 0 || snapshot.server.status === 'stopping'}
          onClick={() => {
            void perform(() => api.server.stop(), false)
          }}
        >
          <Square size={14} />
          {t('Остановить')}
        </Button>
      </Tooltip>
      <Tooltip text={t('Перезапуск недоступен: мягкая остановка не подтверждена')}>
        <Button
          variant="secondary"
          size="icon"
          aria-label={t('Перезапустить')}
          disabled
          onClick={() => {
            void perform(() => api.server.restart(), false)
          }}
        >
          <RotateCw size={16} />
        </Button>
      </Tooltip>
    </div>
  )
}

function ServerIdentity({ snapshot }: { snapshot: Snapshot }): React.JSX.Element {
  return (
    <div className="server-identity">
      <ServerGlyph status={snapshot.server.status} />
      <div>
        <div className="eyebrow">ABIOTIC FACTOR / DEDICATED SERVER</div>
        <h2>{snapshot.config.name}</h2>
        <div className="row">
          <Status status={snapshot.server.status} />
        </div>
      </div>
    </div>
  )
}

function CopyableAddress({
  label,
  address,
}: {
  label: string
  address: string
}): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="server-address">
      <span className="muted small">{label}</span>
      <div className="row">
        <code>{address}</code>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('Копировать {{label}}', { label })}
          onClick={() => {
            void navigator.clipboard
              .writeText(address)
              .then(() => toast.success(t('Адрес скопирован')))
          }}
        >
          <Copy size={13} />
        </Button>
      </div>
    </div>
  )
}

function ServerDetailGrid({
  snapshot,
  network,
}: {
  snapshot: Snapshot
  network: NetworkInfo | null
}): React.JSX.Element {
  const { t } = useTranslation()
  const port = network?.gamePort ?? snapshot.config.port
  const localNetwork = network ? lanAddress(network.addresses) : undefined
  const externalIP = mappedExternalAddress(network)

  return (
    <div className="server-detail-grid">
      <div>
        <span>{t('Активный мир')}</span>
        <strong>{snapshot.config.world}</strong>
      </div>
      <div>
        <CopyableAddress label={t('Этот компьютер')} address={`127.0.0.1:${port}`} />
      </div>

      {localNetwork ? (
        <div>
          <CopyableAddress label={t('Локальная сеть')} address={`${localNetwork}:${port}`} />
        </div>
      ) : (
        <span className="muted small">
          {network ? t('Сетевые интерфейсы не обнаружены.') : t('Определяем адрес…')}
        </span>
      )}

      {externalIP ? (
        <div>
          <CopyableAddress label={t('Внешний адрес роутера')} address={`${externalIP}:${port}`} />
        </div>
      ) : null}
    </div>
  )
}

export function ServerHero({
  snapshot,
  network,
}: {
  snapshot: Snapshot
  network: NetworkInfo | null
}): React.JSX.Element {
  return (
    <section className="server-hero">
      <ServerIdentity snapshot={snapshot} />
      <ServerDetailGrid snapshot={snapshot} network={network} />
      <div className="server-bottom">
        <ServerControls />
      </div>
    </section>
  )
}
