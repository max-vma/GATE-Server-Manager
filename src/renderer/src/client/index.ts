import type { Api } from '../../../shared/contracts'
import { browserApi } from './browser-api'

export function isWeb(): boolean {
  return !window.api
}

// The only compatibility boundary with the temporary Electron preload.
export const api = new Proxy({} as Api, {
  get: (_target, key: keyof Api) => (window.api ?? browserApi)[key],
})
