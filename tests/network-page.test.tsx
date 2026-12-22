// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useResource } from '../src/renderer/src/hooks/use-resource'
import { lanAddress, mappedExternalAddress } from '../src/renderer/src/lib/network-addresses'
import { NetworkPage } from '../src/renderer/src/pages/network'
import type { NetworkInfo } from '../src/shared/types'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (text: string, values?: Record<string, string>) =>
      text.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => values?.[key] ?? ''),
  }),
}))
vi.mock('../src/renderer/src/hooks/use-resource', () => ({ useResource: vi.fn() }))

const network: NetworkInfo = {
  addresses: ['192.168.1.10'],
  gamePort: 7777,
  queryPort: 27015,
  conflicts: [],
  checkedAt: new Date().toISOString(),
  upnpStatus: 'none',
}

beforeEach(() => {
  Object.defineProperty(window, 'api', { configurable: true, value: { network: { get: vi.fn() } } })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function renderNetwork(data: NetworkInfo): void {
  vi.mocked(useResource).mockReturnValue({ data, loading: false, reload: async () => {} })
  render(<NetworkPage />)
}

describe('network addresses', () => {
  it('selects the LAN adapter and only reveals a fully mapped external address', () => {
    expect(lanAddress(['169.254.1.2', '192.168.1.10'])).toBe('192.168.1.10')
    expect(
      mappedExternalAddress({
        ...network,
        upnpStatus: 'upnp',
        mappedPorts: [7777, 27015],
        externalIP: '203.0.113.7',
      }),
    ).toBe('203.0.113.7')
    expect(
      mappedExternalAddress({
        ...network,
        upnpStatus: 'upnp',
        mappedPorts: [7777],
        externalIP: '203.0.113.7',
      }),
    ).toBeUndefined()
  })

  it('shows loopback above the LAN address and no external address without mapping', () => {
    renderNetwork(network)
    const local = screen.getByText('127.0.0.1:7777')
    const lan = screen.getByText('192.168.1.10:7777')

    expect(local.compareDocumentPosition(lan) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByText('Внешний адрес роутера')).toBeNull()
  })

  it('prefers a private LAN address over a link-local interface', () => {
    renderNetwork({ ...network, addresses: ['169.254.2.3', '192.168.1.10'] })
    expect(screen.getByText('192.168.1.10:7777')).toBeTruthy()
    expect(screen.queryByText('169.254.2.3:7777')).toBeNull()
  })

  it('shows external IP with game port only after both UPnP mappings succeed', () => {
    renderNetwork({
      ...network,
      upnpStatus: 'upnp',
      mappedPorts: [7777, 27015],
      externalIP: '203.0.113.7',
    })
    expect(screen.getByText('203.0.113.7:7777')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Копировать Внешний адрес роутера' })).toBeTruthy()
  })

  it('hides the external address on a partially mapped router', () => {
    renderNetwork({
      ...network,
      upnpStatus: 'failed',
      mappedPorts: [7777],
      externalIP: '203.0.113.7',
    })
    expect(screen.queryByText('203.0.113.7:7777')).toBeNull()
  })

  it('still shows loopback when no LAN interface is found', () => {
    renderNetwork({ ...network, addresses: [] })
    expect(screen.getByText('127.0.0.1:7777')).toBeTruthy()
    expect(screen.getByText('Сетевые интерфейсы не обнаружены.')).toBeTruthy()
  })
})
