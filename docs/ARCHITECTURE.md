# ARCHITECTURE.md — Целевое устройство архитектуры

Фактическое состояние после этапа 3 веб-миграции: сценарии выполняются через
`Application.commands` и `src/main/commands/`; старые `services/*`, `games/*`
и неиспользуемые `app/use-cases/*` удалены. Application и LogService не зависят от Electron.
ApplicationDependencies задаёт каталоги, версию, драйвер, секреты, логгер и интеграции host.
Electron bootstrap и `src/backend/index.ts` используют общий runtime с guard каталога
данных и асинхронным завершением. Desktop-порты реализуются отдельно в ipc/bootstrap.
Настройки v2 разделяют backend/ui, секреты помечены provider id. Node использует
`adapters/windows/secret-storage.ts` (DPAPI CurrentUser), миграция создаёт независимую
проверенную копию настроек. HTTP/SSE пока не реализованы.
Дерево и XState-модель ниже остаются целевым проектом, не заявлением о полной реализации.
Подробности: [отчёт этапа 3](WEB_MIGRATION_STAGE_3.md).

## Обзор слоёв

```text
src/
├── shared/                 # Чистый TS/Zod, выполняется во всех процессах
│   ├── primitives/         # Result, коды ошибок, общие примитивы
│   ├── server/             # config.ts, api.ts
│   ├── settings/           # schema.ts, api.ts
│   ├── installation/       # schema.ts, api.ts
│   ├── configuration/      # schema.ts, api.ts (или sandbox/)
│   ├── worlds/             # schema.ts, api.ts
│   ├── backups/            # manifest.ts, api.ts
│   ├── monitoring/         # schema.ts, api.ts
│   ├── players/            # schema.ts, api.ts
│   └── network/            # schema.ts, api.ts
│
├── main/                   # Node/Electron, только main-процесс
│   ├── bootstrap/          # Electron lifecycle, окно, трей, протокол, CSP
│   ├── app/
│   │   └── use-cases/      # Сценарии, связывающие несколько доменов
│   ├── abiotic/            # Факты об Abiotic Factor (пути, аргументы, INI, Query)
│   ├── server/             # Машина состояний, процесс, публичный API
│   ├── installation/
│   ├── configuration/
│   ├── worlds/
│   ├── backups/
│   ├── monitoring/
│   ├── settings/
│   ├── logging/
│   ├── infra/              # filesystem, archives, ini, process-driver
│   └── ipc/                # Регистрация команд/запросов/событий из реестра
│
├── preload/
│   └── index.ts            # Тонкий мост: строит window.api из реестра IPC
│
└── renderer/src/
    ├── app/                # Маршрутизатор, layout, провайдеры
    ├── features/
    │   ├── server/
    │   ├── installation/
    │   ├── configuration/
    │   ├── worlds/
    │   ├── backups/
    │   ├── monitoring/
    │   ├── players/
    │   ├── network/
    │   └── settings/
    └── shared/             # UI-кит, форматирование, локализация, общие хуки
```

## Правила зависимостей

| Источник               | Может импортировать                          | Не может импортировать                                                   |
| ---------------------- | -------------------------------------------- | ------------------------------------------------------------------------ |
| `shared/*`             | Только `shared/*`, чистый TS/Zod             | `main`, `renderer`, `preload`, `electron`, `node:*`                      |
| `main/*`               | `shared/*`, `main/*` (внутри), Node/Electron | `renderer`, `preload`, React                                             |
| `preload/*`            | `shared/*`                                   | `main`, `renderer`, Node/Electron (кроме `contextBridge`, `ipcRenderer`) |
| `renderer/*`           | `shared/*`, `renderer/*`                     | `main`, `preload`, `electron`, `node:*`                                  |
| `main/infra/*`         | `shared/*`, Node                             | `main/*` бизнес-модули (кроме явных вызовов)                             |
| `main/app/use-cases/*` | `main/*` доменные модули через их `index.ts` | Внутренности модулей                                                     |

**Публичная граница модуля** — только `index.ts`. Другие модули не импортируют внутренние файлы.

## Доменные модели и контракты

### Принцип: Zod-схема = единственный источник истины

- TypeScript-тип выводится: `export type ServerConfig = z.infer<typeof serverConfigSchema>`
- Не пишем ручной `interface` рядом со схемой.
- Значения по умолчанию — в `.default(...)` внутри схемы.
- Константы (таймауты, лимиты) — в `constants.ts` модуля, только если используются в нескольких файлах модуля.

### Структура домена в `shared/<domain>/`

```
shared/<domain>/
  schema.ts       # Zod-схемы + выведенные типы + defaults
  api.ts          # Операции (inputs/outputs), события домена
  index.ts        # Реэкспорт публичного API
```

### Реестр IPC (единый источник)

- Один файл/модуль описывает все операции, запросы, события по доменам.
- Из него генерируются:
  - Схемы входа/выхода для валидации.
  - Типы `window.api` для preload.
  - Регистрация обработчиков в main.
- Никаких ручных списков каналов, `READS`, `STOPPED_OPERATIONS`.

## Процесс сервера — XState-автомат

### Состояния

```
stopped ──start──▶ starting ──process_spawned──▶ starting (ready=false)
                                                      │
                                                      ▼ query_ready
                                                running (ready=true)
                                                      │
                              ┌──────────────────────┴──────────────────────┐
                              ▼                                               ▼
                         stopping ◀──stop/forceStop─────────────────▶ crashed
                              │                                               │
                              ▼                                               ▼
                         stopped ◀───manual_stop─────────────▶ auto_restart?
                                                                              │
                                                                      ┌────────┴────────┐
                                                                      ▼                 ▼
                                                                attempt < max      attempt ≥ max
                                                                      │                 │
                                                                      ▼                 ▼
                                                                starting (retry)   stopped (limit)
```

### События (входы автомата)

- `START` (automatic?: boolean)
- `PROCESS_SPAWNED` (pid, identity)
- `QUERY_READY`
- `QUERY_FAILED`
- `STOP_REQUESTED` (force?: boolean)
- `PROCESS_EXITED` (manual: boolean)
- `RESTART_TIMER`
- `IDENTITY_LOST`

### Действия (side effects)

- `spawnProcess(config)` → возвращает pid
- `terminateProcess(identity)` → force kill
- `emitStatus(state)` → событие `server.status`
- `scheduleRestart(attempt)` / `clearRestartTimer()`
- `persistIdentity(record)` / `clearIdentity(record)`

### Guards

- `canStart` = статус `stopped` и нет внешнего процесса
- `canStop` = статус `running`/`starting` и идентичность подтверждена
- `canForceStop` = идентичность подтверждена
- `shouldAutoRestart` = `autoRestart` включён, остановка не ручная, `attempt < maxAttempts`

### Владелец состояния

Только модуль `server` (автомат) меняет состояние процесса.

- `MonitoringService` только сообщает факты (`queryReady`/`queryFailed`), не вызывает `setState`.
- `Installation` не выставляет `installing`/`updating` как статус процесса — это отдельная операция.

## Сценарии (Use Cases)

Расположение: `main/app/use-cases/*.ts`

Примеры:

- `startServer.ts` — проверка портов, updateBeforeStart, запуск автомата.
- `stopServer.ts` — graceful/force, координация с диалогом подтверждения.
- `installServer.ts` — ensureStopped, backup, steamcmd, commit.
- `updateServer.ts` — то же + validate.
- `deleteWorld.ts` — ensureStopped, backup, удаление.
- `restoreBackup.ts` — ensureStopped, pre-restore backup, staging, swap.

Правила:

- Сценарий принимает явные параметры, валидирует их, вызывает доменные модули через их публичный API (`index.ts`).
- Диалоги/подтверждения — на границе (IPC handler / tray), не внутри сценария.
- IPC/трей/автозапуск/планировщик вызывают одни и те же сценарии.
- Чтения (getStatus, listWorlds, getConfig...) — не сценарии, а прямые запросы к доменам.

## Хранение настроек

- `SettingsService` — внутренний модуль `main/settings/`.
- Другие модули не получают `settings.data` целиком.
- Операции: `getConfig()`, `saveConfig(config)`, `getSettings()`, `saveSettings(settings)`, `getBackupRoot()`, `isSecretLocked()`.
- Пароль: только в `safeStorage`, никогда в открытом виде в файлах/логах/IPC.
- Миграция схемы настроек — внутри `settings/`, тесты на временных файлах.

## IPC и Preload

### Реестр (единый источник)

```ts
// shared/ipc/registry.ts (примерная структура)
export const ipcRegistry = {
  server: {
    start: { input: void, output: void, events: ['status'] },
    stop: { input: void, output: void, events: ['status'] },
    forceStop: { input: { confirm: true }, output: void, events: ['status'] },
    getStatus: { input: void, output: ServerState },
    onStatusChange: ServerState,
    onLog: LogLine[],
  },
  // ... другие домены
}
```

### Preload

Строит `window.api` автоматически из реестра. Ручного дублирования методов нет.

### Транспорт (main/ipc/)

- Проверка отправителя (`senderFrame`, URL, `contextIsolation`, `sandbox`).
- Валидация входа через схему реестра.
- Вызов сценария (для команд) или доменного запроса (для чтений).
- Нормализация ошибок: `{ ok: false, error: { code, message, details } }`.
- Валидация выхода/событий в dev/test (или всегда, если дешево).
- Проверка полноты: при старте/в тестах — у каждой операции из реестра есть обработчик; лишние обработчики без описания — ошибка.

## Renderer — Features + TanStack Query

### Структура `features/<domain>/`

```
features/<domain>/
  api.ts           # Хуки useXxx, ключи запросов, инвалидация по событиям
  components/      # UI-компоненты домена
  pages/           # Страницы (если несколько) или одна страница
```

### Данные

- **TanStack Query**: серверные данные (config, worlds, backups, metrics, players, network, installation info).
- **События main** (`onStatusChange`, `onLog`, `onProgress`, `onMetrics`) → инвалидация/обновление конкретных запросов, не перезагрузка всего `snapshot`.
- **Zustand**: только локальное UI-состояние (модальные окна, вкладки, фокус, `dirty` конкретной формы).

### Навигация и dirty

- `useDirty(formKey)` — флаг грязности привязан к форме/маршруту.
- Блокировка ухода с маршрута при `dirty` — через `useEffect` + `beforeunload` / `NavLink.onClick`.
- Нет глобального `dirty` для всего приложения.

## Безопасность (сохраняется без изменений)

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`.
- `shell: false`, `spawn` только с массивами аргументов.
- Проверка путей: `inside(root, relative)`, `rejectLinks`, `writable`, `protectedRoots`.
- `safeStorage` для паролей, не в plaintext.
- IPC: проверка `senderFrame === mainFrame`, trusted URL, схема входа.
- CSP: `script-src 'self'` (prod), `connect-src` только dev WS origin.

## Инфраструктура (main/infra/)

Конкретные функции, не абстракции:

- `filesystem.ts` — `exists`, `walk`, `atomicWrite`, `rejectLinks`, `inside`, `diskFree`, `writable`.
- `archives.ts` — `createArchive`, `extractArchive`, `copyArchive` (streaming, CRC, лимиты).
- `ini.ts` — `readIni`, `saveIni`, `patchIni`, `readSection`, `revision` (сохраняет неизвестные ключи/комментарии).
- `process-driver.ts` — `inspect`, `launch`, `terminate` (PowerShell-скрипт, строгая идентичность).
- `logging.ts` — `LogService` (tail файлов, батчинг, редукция секретов).

## Abiotic Factor (main/abiotic/)

Единое место знаний об игре:

- `constants.ts` — `APP_ID = '2857200'`, `STEAMCMD_URL`, порты, лимиты игроков.
- `paths.ts` — функции: `executable(root)`, `saved(root)`, `worlds(root)`, `logs(root)`, `sandboxFile(root, world)`, `adminFile(root)`.
- `launch-arguments.ts` — `buildArgs(config, redact?)` → `string[]`.
- `sandbox-file.ts` — схема/валидация/импорт/экспорт `SandboxSettings.ini`.
- `admin-file.ts` — чтение/запись `[Moderators]` в `Admin.ini`.
- `query.ts` — `queryPlayers(port)` через `gamedig`, схема ответа.

## Тестирование

- Unit/интеграционные: `tests/*.test.ts` (vitest, jsdom, без Electron).
- E2E: `tests/electron/*.spec.ts` (Playwright, production build, временный `userData`).
- Фикстуры: временные директории (`fs.mkdtemp`), поддельные часы/процесс/fs.
- Не запускаем: реальный SteamCMD, игровой сервер, сетевые настройки, реальные сохранения.

## Не входит в архитектуру (⊘)

- RCON / консольные команды / управление банами — не подтверждены.
- Гарантированное сохранение мира при остановке — нет официального механизма.
- Автоматическая настройка брандмауэра и гарантированная доступность через NAT/CG-NAT. UPnP IGD поддерживается только для запущенного не-LAN сервера при доступном роутере; внешний доступ не подтверждается.
- Подпись установщика (SmartScreen предупредит).
- Linux/macOS.
