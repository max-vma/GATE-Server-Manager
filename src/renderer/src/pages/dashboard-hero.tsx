import { Copy, Play, RotateCw, Square } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { isServerActive, type Snapshot } from '../../../shared/types'
import { Status } from '../components/common'
import { Button } from '../components/ui/button'
import { Tooltip } from '../components/ui/tooltip'
import { useSnapshot } from '../hooks/use-snapshot'
import { perform, useAppStore } from '../stores/app'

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
          void perform(() => window.api.server.start())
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
            void perform(() => window.api.server.stop(), false)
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
            void perform(() => window.api.server.restart(), false)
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
      <div className="server-glyph">
        <div />
        <div />
        <div />
      </div>
      <div>
        <div className="eyebrow">ABIOTIC FACTOR / DEDICATED SERVER</div>
        <h2>{snapshot.config.name}</h2>
        <div className="row">
          <Status status={snapshot.server.status} />
          <span className="muted mono">
            {snapshot.server.pid ? `PID ${snapshot.server.pid}` : 'WINDOWS / X64'}
          </span>
        </div>
      </div>
    </div>
  )
}

function ServerDetailGrid({
  snapshot,
  address,
  onCopy,
}: {
  snapshot: Snapshot
  address: string
  onCopy: () => void
}): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="server-detail-grid">
      <div>
        <span>{t('Активный мир')}</span>
        <strong>{snapshot.config.world}</strong>
      </div>
      <div>
        <span>{t('Локальный адрес')}</span>
        <div className="row">
          <code>{address}</code>
          <Button variant="ghost" size="icon" aria-label={t('Копировать')} onClick={onCopy}>
            <Copy size={13} />
          </Button>
        </div>
      </div>
      <div>
        <span>QUERY / UDP</span>
        <strong className="mono">{snapshot.config.queryPort}</strong>
      </div>
    </div>
  )
}

export function ServerHero({ snapshot }: { snapshot: Snapshot }): React.JSX.Element {
  const { t } = useTranslation()
  const address = `127.0.0.1:${snapshot.config.port}`

  const copyAddress = (): void => {
    void navigator.clipboard.writeText(address).then(() => toast.success(t('Адрес скопирован')))
  }

  return (
    <section className="server-hero">
      <ServerIdentity snapshot={snapshot} />
      <ServerDetailGrid snapshot={snapshot} address={address} onCopy={copyAddress} />
      <div className="server-bottom">
        <span className="muted">
          {snapshot.server.message ?? t('Управление локальным экземпляром сервера')}
        </span>
        <ServerControls />
      </div>
    </section>
  )
}
