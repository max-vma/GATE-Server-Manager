# Исходное состояние веб-миграции — этап 0

Дата проверки: 2026-12-27. Исходный commit: `af427073e67a962b883cb3cece922257a010bf8c`.
Среда: Windows x64, Node.js `v24.21.0`, pnpm `12.30.1`.
До работы единственным незакоммиченным файлом был `docs/WEB_MIGRATION_PLAN.md`.

## Исходные проверки

| Команда              | Результат до изменений                                |
| -------------------- | ----------------------------------------------------- |
| `pnpm format:check`  | Код 1: отклонения в 119 файлах, включая план миграции |
| `pnpm lint`          | Код 0, 0 ошибок и 0 предупреждений                    |
| `pnpm typecheck`     | Код 0                                                 |
| `pnpm test`          | Код 0, 8 файлов, 57 тестов прошли                     |
| `pnpm build`         | Код 0; main, preload и renderer собраны               |
| `pnpm test:electron` | Код 0, 2 теста production-сборки прошли               |

Сборка предупреждает о renderer-чанке больше 500 kB (основной JS — 585.99 kB)
и времени callback-функций плагинов. Это не ошибки сборки.
Форматирование — исходный долг; массовое переформатирование не входит в этап 0.
Полный список воспроизводится через `pnpm format:check`.

## Карта реализаций и потребителей

В таблице пути относительно `src/main/`, тесты — относительно `tests/`.
«Нет прямого теста» означает отсутствие импорта реализации в текущих тестах,
а не доказательство отсутствия косвенного покрытия.

| Область             | Старый модуль                                                                       | Доменный модуль                               | Фактические потребители и тесты                                                                                                                            |
| ------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Настройки и секреты | `services/settings.ts`                                                              | `settings/index.ts`                           | Application и доменные сервисы используют новый; `storage.test.ts`, `process.test.ts` — старый; `windows-process.test.ts` и Electron E2E — новый           |
| Жизненный цикл игры | `services/server.ts`, `server-policy.ts`, `server-recovery.ts`, `server-restart.ts` | `server/index.ts`, `policy.ts`, `recovery.ts` | Application — новый; `process.test.ts`, `core.test.ts` — старый; `windows-process.test.ts` — новый                                                         |
| Драйвер процесса    | `services/process-driver.ts`                                                        | `process-driver/index.ts`                     | Application создаёт новый WindowsProcessDriver; старый интерфейс реализует ControlledDriver; новый Windows-драйвер проверяется в `windows-process.test.ts` |
| SteamCMD            | `services/steamcmd.ts`                                                              | `steamcmd/index.ts`                           | Application — новый; `core.test.ts` проверяет только парсер/условие успеха старого                                                                         |
| Backup              | `services/backups.ts`                                                               | `backups/index.ts`                            | Application — новый; `storage.test.ts` — старый                                                                                                            |
| Миры                | `services/worlds.ts`                                                                | `worlds/index.ts`                             | Application — новый; `storage.test.ts` — старый                                                                                                            |
| Sandbox/admin INI   | `services/configuration.ts`                                                         | `configuration/index.ts`                      | Application — новый; прямого теста ConfigurationService нет                                                                                                |
| INI primitives      | `services/ini.ts`                                                                   | `infra/ini.ts`                                | Доменные модули — новый; `storage.test.ts`, `core.test.ts` — старый                                                                                        |
| Файлы               | `services/filesystem.ts`                                                            | `infra/filesystem.ts`                         | Application/доменные модули — новый; IPC handlers и `security.ts` ещё используют старый; `storage.test.ts`, `process.test.ts`, `core.test.ts` — старый     |
| ZIP                 | `services/archives.ts`                                                              | `infra/archives.ts`                           | Доменные backup/worlds/SteamCMD — новый; IPC export — старый; `storage.test.ts` — старый                                                                   |
| Логи                | `services/logging.ts`                                                               | `logging/index.ts`                            | Application — новый; `process.test.ts` — старый; `windows-process.test.ts` — новый; electron-log подменяется в этих unit-тестах                            |
| Мониторинг          | `services/monitoring.ts`                                                            | `monitoring/index.ts`                         | Application — новый; прямого теста сбора метрик/Query нет                                                                                                  |
| Сеть и Query        | `services/network.ts`                                                               | `network/index.ts`, `abiotic/query.ts`        | Application/мониторинг — новые; IPC `network.get` ещё использует старый networkInfo                                                                        |
| UPnP                | Нет отдельного старого аналога                                                      | `network/upnp.ts`, `upnp-client.ts`           | Новый server; `upnp.test.ts` с подменой nat-upnp, без изменения роутера                                                                                    |
| Факты игры          | `games/abiotic-factor/adapter.ts`                                                   | `abiotic/*`                                   | Старые сервисы и большая часть unit-тестов — старый; Application/доменные модули и Windows/Electron тесты — новые                                          |

`installation.ts` вызывается Application и не имеет одноимённого дубликата в services.
`utils/errors.ts`, `utils/lock.ts`, `utils/paths.ts` — общие вспомогательные модули.
`shared/contracts.ts` задаёт IPC-входы/выходы/события; shared-модули не являются
второй backend-реализацией.

`app/use-cases/*` — обёртки над Application, не подключённые к действующим точкам входа.
Фактический путь: `index.ts` → Application + `ipc/index.ts` → `ipc/handlers.ts`.
Tray и автозапуск вызывают Application напрямую под lock; планировщик backup
и callback автоперезапуска находятся в Application. Общего command executor пока нет.

В `ipc/index.ts` находятся проверка sender/frame/URL, Zod-валидация, OperationLock,
список операций с ensureStopped и преобразование ошибок в Result.
`installation.cancel` входит в список обходящих lock операций, чтобы отменять текущую установку.
В handlers находятся файловые диалоги, подтверждения, лимит импорта INI и OS-интеграции.

### Различия, которые важно проверить на этапе 1

- Новый server включает UPnP и собственный restart timer; старый использует
  `server-restart.ts`. Механическая замена импортов недостаточна.
- Новые модули используют `abiotic/*`, старые — монолитный adapter; тексты ошибок
  местами отличаются по языку, а тесты часто проверяют подстроки сообщений.
- Даже зелёные storage/process тесты пока не подтверждают паритет новых реализаций.
- Application устанавливает `installing/updating` в состоянии игрового процесса;
  отдельный прогресс SteamCMD также существует. Это место разделения состояний на этапе 1.
- `utils/paths.ts` и отдельные сравнения путей используют lowercase; Linux-перенос
  потребует отдельной проверки регистрозависимости.

## Сценарии, сохраняемые при миграции

| Сценарий                        | Текущий путь и обязательное поведение                                                                                                                                                                                | Проверка / пробел                                                                                                                                                                 |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Установка, обновление, validate | IPC → lock → Application.install → ensureStopped → backup существующего Saved → SteamCMD. Успех требует exit 0, сообщения нужного App ID, отсутствия ошибки и существования EXE; после успеха сохраняется updatedAt  | `core.test.ts`: парсер и условие успеха старого сервиса. Полного orchestration-теста и теста сбоя установки нет                                                                   |
| Запуск                          | IPC/tray/autostart → lock → Application.start: конфликты UDP, optional update → server.start; повторный запуск запрещён, shell:false, аргументы массивом, секреты маскируются                                        | `process.test.ts`, `core.test.ts` — старые реализации. Реальная игра не запускалась                                                                                               |
| Готовность                      | Spawn оставляет starting/ready:false; мониторинг подтверждает идентичность и получает Query-ответ                                                                                                                    | `process.test.ts` проверяет переход вручную через markReady; автоматический Query-путь не покрыт                                                                                  |
| Восстановление процесса         | initialize читает process.json, сверяет PID/EXE/created, восстанавливает starting и ждёт Query; неизвестный внешний процесс запрещает файловые изменения                                                             | Есть проверки sameProcess и сохранения записи, но теста полного restart/recovery нет                                                                                              |
| Остановка                       | stop/restart активной игры возвращают GRACEFUL_UNCONFIRMED. UI показывает предупреждение и лишь после согласия вызывает forceStop, повторно сверяющий идентичность; это не save-and-exit                             | `server-stop.test.ts` — подтверждение/отмена/выход во время диалога; `process.test.ts` — завершение Node-фикстуры/PID reuse; `windows-process.test.ts` — отказ чужой идентичности |
| Конфигурация                    | Zod, атомарная запись и backup settings, секрет отдельно от plaintext config. INI сохраняет неизвестные строки и комментарии, revision защищает от внешних изменений                                                 | `storage.test.ts`, `core.test.ts` — старые реализации; Electron E2E сохраняет имя сервера через настоящий IPC и проверяет reload                                                  |
| Импорт/экспорт миров            | Диалог пути в main, lock + ensureStopped; проверка ZIP/ссылок/путей/лимитов, export/import/copy, запрет удаления активного мира                                                                                      | `storage.test.ts` — round-trip старого WorldsService, запрет traversal/active deletion                                                                                            |
| Backup/restore                  | Остановленная игра, manifest, staged restore и pre-restore backup; плохой архив не должен менять текущий Saved                                                                                                       | `storage.test.ts` — старый BackupService, manifest, восстановление, повреждённый архив, запрет при активной игре                                                                  |
| Отмена установки                | IPC без общего lock → steam.cancel: abort загрузки и kill дочернего SteamCMD; run сообщает CANCELLED, освобождает controller/child; download finally удаляет staging/ZIP; Application пересчитывает состояние по EXE | В исходном наборе нет теста отмены, очистки и повторного запуска. Добавить с подменой загрузки/процесса до переноса транспорта                                                    |
| Выход менеджера                 | Закрытие окна может скрыть его в tray. Выход при занятом lock запрещён; подтверждённую игру можно оставить, прекратив мониторинг/авторестарт/продление UPnP                                                          | Прочитано в index.ts; полного lifecycle E2E нет                                                                                                                                   |

Другие исходные тесты: `dashboard-glyph.test.tsx` и `network-page.test.tsx`
проверяют UI; `upnp.test.ts` проверяет аренды, продление, отмену, чужие правила и timeout.
Electron E2E проверяет sandbox/preload, навигацию, сохранение настроек и обнаружение
синтетической установки через настоящий PowerShell inspect.

## Временные фикстуры

Переиспользуемые фикстуры выделены из существующих тестов в `tests/fixtures/`:

- `temporary-directory.ts`: уникальный каталог в `os.tmpdir()/opencode`, на текущей
  машине — `C:/Users/maxx/AppData/Local/Temp/opencode`. storage/process тесты удаляют
  его в afterEach, включая созданные backup, архивы и process.json.
- `storage.ts`: тестовый SecretStorage и INI с CRLF, комментариями, неизвестным ключом
  и повторяющимися строками другой секции. Используются storage/core тестами.
  Test codec не является шифрованием и не предназначен для production.
- `archive.ts`: однозаписный ZIP, включая traversal, symlink mode и неверный CRC;
  существующие storage тесты проверяют отказы, лимит размера и junction destination.
- `controlled-driver.ts`: настоящий управляемый Node child с синтетической идентичностью;
  process тесты завершают его в afterEach. Файл фиктивного EXE никогда не исполняется.

Настройки (включая повреждённый JSON и резервную копию), Saved/миры и архивы создаются
тестами во временных каталогах из строк, а не копируются из пользовательской установки.
Windows/Electron тесты также используют собственные mkdtemp и finally/afterEach cleanup.
Реальный Steam depot не загружался, сохранения пользователя не использовались,
настройки Windows/брандмауэра/роутера не менялись.

## Граница этапа

После выделения фикстур повторно выполнены:

- `pnpm lint`: код 0, 0 ошибок и 0 предупреждений.
- `pnpm test`: код 0, те же 8 файлов и 57 тестов прошли.
- `pnpm build`: код 0, включая повторный `pnpm typecheck`; предупреждение
  о чанке 585.99 kB сохраняется.
- `pnpm format:check`: код 1, осталось 115 исходных файлов; изменённые тесты,
  новые фикстуры и документы отформатированы. ROADMAP.md исключён существующим
  `.prettierignore`.
- `git diff --check`: код 0.

Electron E2E (2/2) выполнен до выделения test-only фикстур; runtime и E2E-код
в этом этапе не изменялись.

Этап 0 подготавливает проверяемую исходную точку и фикстуры. Следующий этап —
консолидация реализаций с переносом покрытия на реально используемые модули.
Функциональная Windows-приёмка игры, portable и веб-интерфейса здесь не заявляется.
