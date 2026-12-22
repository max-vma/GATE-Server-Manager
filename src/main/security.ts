import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { net, protocol, session } from 'electron'

import { inside } from './services/filesystem'

const dirname = path.dirname(fileURLToPath(import.meta.url))
const rendererRoot = path.join(dirname, '../renderer')

export function registerGateScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'gate', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ])
}

export function isTrustedUrl(url: string, devUrl: string | undefined): boolean {
  try {
    const parsed = new URL(url)

    if (devUrl) return parsed.origin === new URL(devUrl).origin

    return parsed.protocol === 'gate:' && parsed.host === 'app' && parsed.pathname === '/index.html'
  } catch {
    return false
  }
}

function contentSecurityPolicy(devUrl: string | undefined): string {
  const scriptSource = devUrl ? "'self' 'unsafe-inline'" : "'self'"
  const connectSource = devUrl
    ? `'self' ${new URL(devUrl).origin.replace('http:', 'ws:')}`
    : "'self'"

  return [
    "default-src 'none'",
    `script-src ${scriptSource}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src ${connectSource}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-src 'none'",
    "object-src 'none'",
  ].join('; ')
}

export function configureSession(devUrl: string | undefined): void {
  const current = session.defaultSession
  const csp = contentSecurityPolicy(devUrl)

  current.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  current.setPermissionCheckHandler(() => false)
  current.webRequest.onHeadersReceived((details, callback) =>
    callback({
      responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [csp] },
    }),
  )
}

export function registerGateProtocol(): void {
  protocol.handle('gate', async (request) => {
    try {
      const url = new URL(request.url)

      if (url.host !== 'app' || request.method !== 'GET') {
        return new Response('Forbidden', { status: 403 })
      }

      const relative = decodeURIComponent(url.pathname).replace(/^\//, '') || 'index.html'
      const file = inside(rendererRoot, relative)

      return await net.fetch(pathToFileURL(file).toString())
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}
