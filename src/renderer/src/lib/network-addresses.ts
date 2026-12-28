import type { NetworkInfo } from '../../../shared/types'

export function lanAddress(addresses: string[]): string | undefined {
  return (
    addresses.find((address) => address.startsWith('192.168.')) ??
    addresses.find(
      (address) => address.startsWith('10.') || /^172\.(1[6-9]|2\d|3[01])\./.test(address),
    ) ??
    addresses.find((address) => address !== '127.0.0.1')
  )
}

export function mappedExternalAddress(data: NetworkInfo | null): string | undefined {
  if (data?.upnpStatus !== 'upnp') return undefined

  if (!data.mappedPorts?.includes(data.gamePort) || !data.mappedPorts.includes(data.queryPort)) {
    return undefined
  }

  return data.externalIP
}
