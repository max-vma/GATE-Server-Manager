# Этап 7 — браузерная приёмка и удаление Electron

Дата: 2026-12-28. Код удаления Electron и автоматическая приёмка реализованы.
**Windows-релиз не объявлен готовым:** ручная приёмка на чистой Windows ещё не выполнена.
Этап 8 не начат.

## Изменения

- Удалены Electron host/bootstrap/window/security, preload, старые IPC handlers,
  electron-vite/electron-builder и их конфиги/зависимости. Установщик больше не собирается.
- `build` собирает только Node backend и web; `dev --config <absolute JSON>` пересобирает
  и запускает backend без Electron. Playwright по умолчанию использует `tests/browser`.
- Удалены desktop E2E и тесты удалённого IPC/нативного диалога остановки. Их браузерные
  эквиваленты проверяют отсутствие bridge/require, навигацию, сохранение, остановленную
  синтетическую установку и явное подтверждение force-stop (без обещания сохранения).
- UI всегда использует browserApi. Удалены `window.api`, его declaration, proxy и
  ветвления isWeb. Сохранены серверные ревизии и явное поведение пароля keep/replace/clear.
- При browser offline SSE закрывается и показывается disconnected. Online перечитывает
  ресурсы, не повторяя mutation; грязные формы остаются. Это исправление обнаружено E2E:
  Chromium не всегда сам разрывает открытый SSE при эмуляции offline.
- Обновлены README, архитектура, ограничения, инструкции, AGENTS.md и правила ESLint/стиля.
  Добавлена [инструкция обновления/отката](PORTABLE_UPGRADE.md), пользовательские руководства
  включаются в portable ZIP.

Legacy internal contracts/`DesktopActions` остаются внутри ядра как непубличные порты
сценариев. Headless host отвергает нативные диалоги/OS effects; HTTP не публикует эти команды.
Строка `electron-safe-storage` остаётся только маркером старого секрета для безопасной миграции.
`electron-to-chromium` в lockfile — таблица версий транзитивного browserslist, не runtime Electron.
Каталоги `src/main`/`src/renderer` сохранили исторические имена; в них нет Electron entry point.
Старые игнорируемые результаты в out/dist могут оставаться от предыдущих сборок;
новая упаковка берёт только явные backend/web, не старые main/preload.

## Матрица автоматической приёмки

| Сценарий                                                                            | Покрытие                                                                                         |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Настройка администратора, login/logout, Host/Origin, CSRF, instance, лимиты         | `http-api.test.ts`, Browser E2E                                                                  |
| Секреты отсутствуют в HTTP snapshot/errors/logs; DPAPI и несовместимый provider     | `http-api.test.ts`, `logging.test.ts`, `dpapi.test.ts`, `settings-v2.test.ts`, Browser E2E       |
| Backup/restore, предварительная копия, отмена подтверждения                         | `storage.test.ts`, `backend-runtime.test.ts`, Browser E2E                                        |
| Внешний INI edit, неизвестные строки, stale world/revision                          | `configuration.test.ts`, `http-transfers.test.ts`, Browser E2E                                   |
| Повреждённые настройки и защита будущих версий                                      | `storage.test.ts`, `settings-v2.test.ts`                                                         |
| Миграция копий legacy/v2, источник не меняется, повторный запуск                    | `settings-migration.test.ts`, `backend-entry.test.ts`                                            |
| Небезопасные ZIP, CRC, пути/ссылки, upload/download/session/cleanup                 | `storage.test.ts`, `http-transfers.test.ts`, `staging-cleanup.test.ts`                           |
| Общая блокировка, параллельные команды, отмена, dedup lost response                 | `commands.test.ts`, `http-api.test.ts`, `http-operations.test.ts`, `web-client.test.ts`          |
| SSE replay/resync, watermark, reconnect без повтора POST                            | `http-events.test.ts`, `web-client.test.ts`, Browser E2E                                         |
| Recovery процесса без наследования readiness, drain                                 | `process.test.ts`, `backend-runtime.test.ts`, `backend-entry.test.ts`, `windows-process.test.ts` |
| Force-stop только после подтверждения, ошибка идентичности не становится success    | `browser-actions.test.ts`, `process.test.ts`                                                     |
| Native handshake, single instance, занятый порт, путь с кириллицей, повторный drain | `launcher-channel.test.ts`, `launcher-native.test.ts`, portable smoke                            |

Browser E2E теперь содержит пять сценариев: setup/секреты/две вкладки/upload/download/login;
навигация/reload/сохранённая конфигурация; backup/restore; внешний INI edit; offline/online
и настоящий restart built backend с новым входом и сохранённым черновиком.
Сессия переиспользуется между тестами этой последовательности; лимиты входа не ослаблены.
После restart ожидаемая ошибка чтения snapshot закрывается пользователем перед новым входом.

## Проверки

- `pnpm install --offline`: успешно, Electron/toolchain удалены из lockfile и зависимостей.
- `pnpm lint`: 0 ошибок, 0 предупреждений.
- `pnpm typecheck` и `pnpm build`: успешно (также повторены внутри `dist:portable`).
- `pnpm test`: 197/197 в 28 файлах. Было 204: удалены 10 проверок удалённого IPC/native
  stop-dialog, добавлены 3 проверки браузерного force-stop. Покрытие HTTP/ядра сохранено.
- `pnpm test:web`: Chromium, 5/5 вместо прежних 1 browser + 2 Electron E2E.
- `pnpm dist:portable`: успешно; Node/backend/UI/native launcher и инструкции без Electron.
  Архив: `dist/GATE-0.1.0-windows-x64-9240ec0405f54bd1a163a560a1ac2f09.zip`.
- `pnpm test:portable -Archive <этот ZIP>`: два штатных smoke-запуска без системного Node PATH,
  из временного каталога с кириллицей/пробелами; проверены отсутствие Electron и junctions.
- `git diff --check`: код 0 (Git предупреждает о будущей конверсии LF → CRLF).
- `format:check`: остаётся исходный format-долг в 53 неизменённых файлах; изменённые файлы
  отформатированы. Главный UI chunk — 700.24 kB; предупреждение Vite не скрыто.
- pnpm сообщает о 4 deprecated prod dependencies и несовпадении peer range ESLint 10
  у react/jsx-a11y plugins (`pnpm peers check`). Фактический lint проходит; зависимости
  не обновлялись/не понижались ради сокрытия этого долга.

Первый concurrent запуск тестов с упаковкой повторил известный 20 s timeout recovery-теста;
повтор полного `pnpm test` без упаковки прошёл 197/197. Timeouts/assertions не ослаблялись.
Первый запуск упаковки превысил лимит tool 120 s; новый независимый build с лимитом 600 s
завершился и прошёл smoke. Прерванный артефакт `a1b23a3ee91d4000bf4e6e9dc8dfa320`
не используется для приёмки. Промежуточные E2E выявили offline-индикатор, лимит тестовых
логинов и необходимость закрыть ожидаемый error-dialog перед повторным входом; финальная
последовательность проходит без retry и без ослабления backend-защиты.

## Ручная приёмка — ещё не выполнена

На отдельной чистой Windows x64 без установленного Node:

- [ ] Распаковать ZIP, запустить GATE.exe обычным пользователем; убедиться в отсутствии консоли.
- [ ] Проверить открытие default browser, повторный запуск, меню состояния и открытие logs.
- [ ] Завершить только тестовый backend при работающем трее: stopped/error без auto-restart;
      перезапустить менеджер и проверить recovery на согласованной синтетической фикстуре.
- [ ] Явно включить autostart, выполнить выход/вход Windows, проверить единственный tray,
      отсутствие автозапуска игры/браузера; отключить и проверить удаление своей записи.
- [ ] Проверить перенос в новый путь, независимый backup данных и откат по инструкции.
- [ ] Проверить недоступность DPAPI-секрета под другим пользователем без молчаливого сброса.

Реальная игра, Steam depot, настоящие saves, WAN/TLS proxy и большие медленные uploads
не проверены. Реальные игровые испытания требуют отдельного согласования.
Автотесты не включают autostart и не меняют настройки ОС/брандмауэра/роутера.
Публикации релиза и коммита не выполнялось. Linux/Wine/Docker не начаты до Windows-приёмки.
