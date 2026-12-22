import { Copy, Network, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { NetworkInfo } from '../../../shared/types'
import { Loading, Notice, PageTitle, Panel } from '../components/common'
import { Button } from '../components/ui/button'
import { useResource } from '../hooks/use-resource'

function NetworkHeader({ onReload }: { onReload: () => Promise<void> }): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <PageTitle
      eyebrow="SYSTEM / CONNECTIVITY"
      title={t('Сетевая диагностика')}
      description={t('Локальные интерфейсы и проверка привязки UDP-портов.')}
      actions={
        <Button
          variant="secondary"
          onClick={() => {
            void onReload()
          }}
        >
          <RefreshCw size={15} />
          {t('Обновить')}
        </Button>
      }
    />
  )
}

function AddressPanel({
  addresses,
  gamePort,
}: {
  addresses: string[]
  gamePort: number
}): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <Panel title={t('Локальные IPv4-адреса')} label="NETWORK INTERFACES">
      {addresses.length > 0 ? (
        addresses.map((address) => (
          <div className="network-address" key={address}>
            <Network size={18} />
            <code>
              {address}:{gamePort}
            </code>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('Копировать')}
              onClick={() => {
                void navigator.clipboard.writeText(`${address}:${gamePort}`)
              }}
            >
              <Copy size={15} />
            </Button>
          </div>
        ))
      ) : (
        <p className="muted">{t('Сетевые интерфейсы не обнаружены.')}</p>
      )}
    </Panel>
  )
}

function PortsPanel({ data }: { data: NetworkInfo }): React.JSX.Element {
  const { t } = useTranslation()
  const ports = [data.gamePort, data.queryPort]

  return (
    <Panel title={t('Проверка портов')} label="LOCAL UDP BIND">
      {ports.map((port) => (
        <div className="preference-row" key={port}>
          <code>{port} / UDP</code>
          <span className={data.conflicts.includes(port) ? 'accent' : 'success'}>
            {t(data.conflicts.includes(port) ? 'Занят или недоступен' : 'Свободен локально')}
          </span>
        </div>
      ))}
      <p className="muted small">
        {t('Порты запущенного сервера ожидаемо заняты. Проверка не определяет владельца порта.')}
      </p>
    </Panel>
  )
}

function NetworkContent({
  data,
  loading,
}: {
  data: NetworkInfo | null
  loading: boolean
}): React.JSX.Element | null {
  if (loading) return <Loading />
  if (!data) return null

  return (
    <div className="two-columns">
      <AddressPanel addresses={data.addresses} gamePort={data.gamePort} />
      <PortsPanel data={data} />
    </div>
  )
}

function ConnectionGuide(): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <Panel title={t('Подключение друзей')}>
      <ol className="instructions">
        <li>
          <strong>Windows Firewall</strong>
          <p>
            {t(
              'Откройте «Брандмауэр Защитника Windows в режиме повышенной безопасности». Создайте разрешающее входящее правило UDP для выбранных игрового и Query-портов в используемом профиле сети. Ограничьте область адресов, если доступ нужен только из LAN.',
            )}
          </p>
        </li>
        <li>
          <strong>{t('Маршрутизатор / NAT')}</strong>
          <p>
            {t(
              'Закрепите локальный IPv4 сервера в DHCP роутера. Создайте перенаправление UDP игрового и Query-порта на этот адрес. Для режима LANOnly дополнительно используется порт 14001 в локальной сети.',
            )}
          </p>
        </li>
        <li>
          <strong>CG-NAT</strong>
          <p>
            {t(
              'При CG-NAT входящие подключения через обычный проброс портов могут быть недоступны. Уточните у провайдера возможность публичного IPv4. Адрес 127.0.0.1 подходит только для этого компьютера.',
            )}
          </p>
        </li>
      </ol>
    </Panel>
  )
}

export function NetworkPage(): React.JSX.Element {
  const { data, loading, reload } = useResource(window.api.network.get)
  const { t } = useTranslation()

  return (
    <>
      <NetworkHeader onReload={reload} />
      <NetworkContent data={data} loading={loading} />
      <Notice>
        {t(
          'Локально свободный порт не доказывает доступность из интернета. Внешние проверки и автоматическая настройка роутера не выполняются.',
        )}
      </Notice>
      <ConnectionGuide />
    </>
  )
}
