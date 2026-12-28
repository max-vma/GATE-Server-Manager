import i18n from 'i18next'
import { toast } from 'sonner'

import type { Api } from '../../../shared/contracts'
import type { ServerConfig, Settings } from '../../../shared/schemas'
import type { Result, SandboxDocument } from '../../../shared/types'
import { formConfig } from './config'
import { confirmAction } from './dialogs'
import { snapshot, subscribe } from './event-stream'
import { download, upload } from './files'
import { failure, http } from './transport'

const success = (): Result<void> => ({ ok: true, data: undefined })

function directory() {
  toast.info(
    i18n.t(
      'Каталоги находятся на backend. Укажите installDirectory/serverDirectory и backupDirectory в локальном backend.json и перезапустите backend.',
    ),
  )

  return Promise.resolve({ ok: true as const, data: null })
}

async function stop() {
  if (
    !(await confirmAction(
      'Перед остановкой выполните Force World Save в игре. Принудительное завершение не гарантирует сохранение. Завершить процесс?',
    ))
  ) {
    return success()
  }

  return http.command('web.server.forceStop', { confirmed: true })
}

export async function saveConfig(
  config: ServerConfig,
  revision = http.configurationRevision,
): Promise<Result<ServerConfig>> {
  const { password, ...fields } = config
  // Public snapshots carry flags; never send them back as game configuration fields.
  const publicFields = {
    name: fields.name,
    maxPlayers: fields.maxPlayers,
    port: fields.port,
    queryPort: fields.queryPort,
    world: fields.world,
    lanOnly: fields.lanOnly,
  }
  const result = await http.command('web.configuration.apply', {
    config: publicFields,
    password: password ? { action: 'replace', value: password } : { action: 'keep' },
    revision,
  })

  return result.ok ? { ok: true, data: { ...publicFields, password: '' } } : result
}

async function confirmed<K>(
  message: string,
  action: () => Promise<Result<K>>,
): Promise<Result<K | undefined>> {
  return (await confirmAction(message)) ? action() : { ok: true, data: undefined }
}

export const browserApi: Api = {
  app: {
    snapshot,
    info: async () => {
      const result = await snapshot()

      return result.ok ? { ok: true, data: result.data.app } : result
    },
    openLogs: () => download('logs'),
    onNavigate: (callback) => subscribe('navigate', callback),
  },
  server: {
    start: () => http.command('server.start', undefined),
    stop,
    forceStop: stop,
    restart: () =>
      confirmed(
        'Перезапустить сервер? Без подтверждённого безопасного завершения перезапуск активного процесса будет отклонён.',
        () => http.command('web.server.restart', { confirmed: true }),
      ),
    getStatus: () => http.command('server.getStatus', undefined),
    onStatusChange: (callback) => subscribe('status', callback),
    onLog: (callback) => subscribe('logs', callback),
  },
  installation: {
    selectDirectory: directory,
    detectExistingServer: directory,
    install: () => http.command('installation.install', undefined),
    update: () => http.command('installation.update', undefined),
    validate: () => http.command('installation.validate', undefined),
    cancel: () => http.command('installation.cancel', undefined),
    get: () => http.command('installation.get', undefined),
    openDirectory: () => {
      toast.info(i18n.t('Путь установки показан на странице. Папка находится на backend.'))

      return Promise.resolve(success())
    },
    onProgress: (callback) => subscribe('progress', callback),
  },
  configuration: {
    get: async () => {
      const result = await http.command('web.configuration.get', undefined)

      return result.ok ? { ok: true, data: formConfig(result.data) } : result
    },
    save: saveConfig,
    reset: () => Promise.resolve(failure('CONFIRM_REQUIRED', 'Используйте форму настроек.')),
  },
  sandbox: {
    get: () => http.command('sandbox.get', undefined),
    save: (input) => http.command('sandbox.save', input),
    import: () => upload<SandboxDocument>('sandbox'),
    export: () => download('sandbox'),
  },
  worlds: {
    list: () => http.command('worlds.list', undefined),
    import: async () => {
      const result = await upload<void>('worlds')

      return result.ok ? success() : result
    },
    export: (id) => download('worlds', id),
    copy: (id) => http.command('worlds.copy', id),
    delete: (id) =>
      confirmed('Удалить мир? Сначала будет создана резервная копия Saved.', () =>
        http.command('web.worlds.delete', { id, confirmed: true }),
      ),
    open: (id) => {
      toast.info(i18n.t('Мир на backend: {{id}}', { id }))

      return Promise.resolve(success())
    },
  },
  backups: {
    list: () => http.command('backups.list', undefined),
    create: () => http.command('backups.create', undefined),
    restore: (id) =>
      confirmed('Восстановить Saved? Текущие данные будут предварительно скопированы.', () =>
        http.command('web.backups.restore', { id, confirmed: true }),
      ),
    delete: (id) =>
      confirmed('Удалить эту резервную копию безвозвратно?', () =>
        http.command('web.backups.delete', { id, confirmed: true }),
      ),
    export: (id) => download('backups', id),
    selectDirectory: async () => directory(),
  },
  monitoring: {
    getMetrics: () => http.command('monitoring.getMetrics', undefined),
    onMetrics: (callback) => subscribe('metrics', callback),
  },
  players: {
    get: () => http.command('players.get', undefined),
    getAdmins: () => http.command('players.getAdmins', undefined),
    saveAdmins: (input) => http.command('players.saveAdmins', input),
  },
  network: { get: () => http.command('network.get', undefined) },
  settings: {
    get: () => http.command('settings.get', undefined),
    save: (input) => saveSettings(input),
  },
  logs: { export: () => download('logs') },
}

export function saveSettings(
  settings: Settings,
  revision = http.settingsRevision,
): Promise<Result<Settings>> {
  return http.command('web.settings.save', { settings, revision })
}
