import { AlertCircle, CheckCircle, Copy, Network, RefreshCw, WifiOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { NetworkInfo } from '../../../shared/types'
import { api } from '../client'
import { Loading, Notice, PageTitle, Panel } from '../components/common'
import { Button } from '../components/ui/button'
import { useResource } from '../hooks/use-resource'
import { lanAddress, mappedExternalAddress } from '../lib/network-addresses'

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

function AddressRow({
  label,
  address,
  port,
}: {
  label: string
  address: string
  port: number
}): React.JSX.Element {
  const { t } = useTranslation()
  const connection = `${address}:${port}`

  return (
    <div className="network-address">
      <Network size={18} />
      <div className="network-address-details">
        <span className="muted small">{label}</span>
        <code>{connection}</code>
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label={t('Копировать {{label}}', { label })}
        onClick={() => {
          void navigator.clipboard.writeText(connection)
        }}
      >
        <Copy size={15} />
      </Button>
    </div>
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
  const localNetwork = lanAddress(addresses)

  return (
    <Panel title={t('Локальные IPv4-адреса')} label="NETWORK INTERFACES">
      <AddressRow label={t('Этот компьютер')} address="127.0.0.1" port={gamePort} />
      {localNetwork ? (
        <AddressRow label={t('Локальная сеть')} address={localNetwork} port={gamePort} />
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

function UpnpStatusPanel({ data }: { data: NetworkInfo }): React.JSX.Element {
  const { t } = useTranslation()
  const status = data.upnpStatus ?? 'none'
  const externalIP = mappedExternalAddress(data)

  const statusConfig = {
    upnp: { label: t('Порты проброшены через UPnP'), icon: CheckCircle, color: 'success' },
    checking: { label: t('Настройка UPnP…'), icon: RefreshCw, color: 'muted' },
    failed: { label: t('Не удалось пробросить все порты'), icon: AlertCircle, color: 'accent' },
    none: { label: t('Не проверялось'), icon: WifiOff, color: 'muted' },
  }

  const cfg = statusConfig[status]
  const Icon = cfg.icon

  return (
    <Panel title={t('Внешний доступ (UPnP)')} label="PORT MAPPING">
      <div className="preference-row">
        <span>
          <Icon size={16} className={cfg.color} />
          <strong style={{ marginLeft: 8 }}>{cfg.label}</strong>
        </span>
      </div>
      {externalIP ? (
        <AddressRow label={t('Внешний адрес роутера')} address={externalIP} port={data.gamePort} />
      ) : null}
      {data.mappedPorts?.length ? (
        <p>
          {t('Проброшенные UDP-порты')}: {data.mappedPorts.join(', ')}
        </p>
      ) : null}
      {data.upnpMessage ? <p className="muted small">{data.upnpMessage}</p> : null}
      {status === 'none' ? (
        <p className="muted small">
          {t('UPnP включается при запуске сервера с выключенным LANOnly.')}
        </p>
      ) : null}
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
    <div className="two-columns network-panels">
      <AddressPanel addresses={data.addresses} gamePort={data.gamePort} />
      <UpnpStatusPanel data={data} />
      <PortsPanel data={data} />
    </div>
  )
}

export function NetworkPage(): React.JSX.Element {
  const { data, loading, reload } = useResource(api.network.get, 5000)
  const { t } = useTranslation()

  return (
    <>
      <NetworkHeader onReload={reload} />
      <NetworkContent data={data} loading={loading} />
      {data && data.upnpStatus === 'failed' ? (
        <Notice danger>
          {t(
            'Автоматическая настройка роутера (UPnP) не удалась. Пробросьте порты вручную: игровой {{gamePort}}/UDP и Query {{queryPort}}/UDP на локальный адрес сервера.',
            { gamePort: data.gamePort, queryPort: data.queryPort },
          )}
        </Notice>
      ) : null}
    </>
  )
}
