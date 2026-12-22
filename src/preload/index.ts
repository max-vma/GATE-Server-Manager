import { contextBridge, ipcRenderer } from 'electron'

import type { Api, Channel, Events, Input, Outputs } from '../shared/contracts'
import type { Result } from '../shared/types'

const invoke = <K extends Channel>(channel: K, input?: Input<K>): Promise<Result<Outputs[K]>> =>
  ipcRenderer.invoke(`gate:${channel}`, input)

const on = <K extends keyof Events>(
  event: K,
  callback: (data: Events[K]) => void,
): (() => void) => {
  const handler = (_event: Electron.IpcRendererEvent, data: Events[K]): void => callback(data)

  ipcRenderer.on(`gate:event:${event}`, handler)

  return () => {
    ipcRenderer.removeListener(`gate:event:${event}`, handler)
  }
}

const api: Api = {
  app: {
    snapshot: () => invoke('app.snapshot'),
    info: () => invoke('app.info'),
    openLogs: () => invoke('app.openLogs'),
    onNavigate: (cb) => on('navigate', cb),
  },
  server: {
    start: () => invoke('server.start'),
    stop: () => invoke('server.stop'),
    restart: () => invoke('server.restart'),
    forceStop: (confirm) => invoke('server.forceStop', confirm),
    getStatus: () => invoke('server.getStatus'),
    onStatusChange: (cb) => on('status', cb),
    onLog: (cb) => on('logs', cb),
  },
  installation: {
    selectDirectory: () => invoke('installation.selectDirectory'),
    detectExistingServer: () => invoke('installation.detectExistingServer'),
    install: () => invoke('installation.install'),
    update: () => invoke('installation.update'),
    validate: () => invoke('installation.validate'),
    cancel: () => invoke('installation.cancel'),
    get: () => invoke('installation.get'),
    openDirectory: () => invoke('installation.openDirectory'),
    onProgress: (cb) => on('progress', cb),
  },
  configuration: {
    get: () => invoke('configuration.get'),
    save: (c) => invoke('configuration.save', c),
    reset: () => invoke('configuration.reset'),
  },
  sandbox: {
    get: () => invoke('sandbox.get'),
    save: (s) => invoke('sandbox.save', s),
    import: () => invoke('sandbox.import'),
    export: () => invoke('sandbox.export'),
  },
  worlds: {
    list: () => invoke('worlds.list'),
    import: () => invoke('worlds.import'),
    export: (id) => invoke('worlds.export', id),
    copy: (id) => invoke('worlds.copy', id),
    delete: (id) => invoke('worlds.delete', id),
    open: (id) => invoke('worlds.open', id),
  },
  backups: {
    list: () => invoke('backups.list'),
    create: () => invoke('backups.create'),
    restore: (id) => invoke('backups.restore', id),
    delete: (id) => invoke('backups.delete', id),
    export: (id) => invoke('backups.export', id),
    selectDirectory: () => invoke('backups.selectDirectory'),
  },
  monitoring: {
    getMetrics: () => invoke('monitoring.getMetrics'),
    onMetrics: (cb) => on('metrics', cb),
  },
  players: {
    get: () => invoke('players.get'),
    getAdmins: () => invoke('players.getAdmins'),
    saveAdmins: (value) => invoke('players.saveAdmins', value),
  },
  network: { get: () => invoke('network.get') },
  settings: { get: () => invoke('settings.get'), save: (s) => invoke('settings.save', s) },
  logs: { export: () => invoke('logs.export') },
}

contextBridge.exposeInMainWorld('api', api)
