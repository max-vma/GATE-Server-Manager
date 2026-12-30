# Проверки и приёмка

## Запуск проверок

```powershell
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:web
```

Browser E2E использует production backend/web в `out/`; перед ним нужна сборка.
Для Windows-поставки: `pnpm dist:portable`, затем `pnpm test:portable -Archive <ZIP>`.
Не запускайте тяжёлую упаковку одновременно с процессными тестами: ранее это приводило
к 20 s timeout recovery-теста; отдельный полный повтор проходил без изменения assertions.

Тесты используют временные settings/INI/ZIP, mock SteamCMD/UPnP и контролируемые Node-процессы.
Built-entry/native тесты вызывают настоящий Windows PowerShell/DPAPI текущего пользователя.
Фиктивный игровой EXE не запускается как игра. Portable smoke проверяет запуск без системного
Node в PATH, кириллицу/пробелы и drain; отсутствие Node в PATH не заменяет чистую Windows.
Настоящие saves, игровые depot и настройки ОС/роутера не затрагиваются.

## Матрица автоматического покрытия

| Сценарий                                                                                | Основные тесты в `tests/`                                                                                                                           |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Setup/login/logout, Host/Origin/CSRF/instance, лимиты                                   | `http-api.test.ts`, `browser/app.spec.ts`                                                                                                           |
| Web first-admin setup, запрет setup через launcher и shutdown                           | `http-api.test.ts`, `launcher-channel.test.ts`, `backend-entry.test.ts`                                                                             |
| Remember после restart, отзыв/expiry/origin/admin binding, повреждённые записи и ссылки | `remembered-devices.test.ts`, `http-api.test.ts`, Browser E2E                                                                                       |
| Секреты не выдаются в HTTP/логах, DPAPI, несовместимый provider                         | `logging.test.ts`, `dpapi.test.ts`, `settings-v2.test.ts`, HTTP/Browser E2E                                                                         |
| Backup/restore и предварительная копия                                                  | `storage.test.ts`, `backend-runtime.test.ts`, Browser E2E                                                                                           |
| Неизвестные INI-строки, внешняя правка, world/revision                                  | `configuration.test.ts`, `http-transfers.test.ts`, Browser E2E                                                                                      |
| Повреждённые/future settings и copy-only миграция                                       | `settings-v2.test.ts`, `settings-migration.test.ts`, `backend-entry.test.ts`                                                                        |
| ZIP/CRC/пути/ссылки, transfers/session/cleanup                                          | `storage.test.ts`, `http-transfers.test.ts`, `staging-cleanup.test.ts`                                                                              |
| Общий lock, отмена SteamCMD, dedup и потерянный ответ                                   | `commands.test.ts`, `steamcmd.test.ts`, `http-operations.test.ts`, `web-client.test.ts`                                                             |
| SSE replay/resync/watermark, offline/reconnect без POST replay                          | `http-events.test.ts`, `web-client.test.ts`, Browser E2E                                                                                            |
| Recovery без старой readiness, Query, restart/backoff и drain                           | `process.test.ts`, `monitoring.test.ts`, `restart-scheduler.test.ts`, `backend-runtime.test.ts`, `backend-entry.test.ts`, `windows-process.test.ts` |
| Force-stop только после подтверждения и проверки идентичности                           | `browser-actions.test.ts`, `process.test.ts`, `windows-process.test.ts`                                                                             |
| Native handshake, single instance, чужой порт, hidden Node, повторный drain             | `launcher-channel.test.ts`, `launcher-native.test.ts`, portable smoke                                                                               |
| Автоматические каталоги, совместимость путей, неизвестные файлы, частичная установка    | `managed-directories.test.ts`, `web-installation.test.ts`, `steamcmd.test.ts`, `browser/installation.spec.ts`, portable smoke                       |

Матрица указывает области, а не обещает исчерпывающее покрытие всех комбинаций.

## Итог миграции (2026-12-27–28)

Удалены дубли services/use-cases и Electron host/preload/IPC/toolchain. Сценарии используют
единое ядро и executor; backend получает явные зависимости. Добавлены Settings v2/DPAPI,
copy-only миграция, ограниченный JSONL-журнал, drain, HTTP/SSE/auth, браузерные transfers,
React-клиент и native portable/tray. Затем добавлены native setup и remembered devices.
Исходные проверки: 57 unit/integration и 2 Electron E2E. Последние проверки до чистки
документации: 214 тестов в 30 файлах, 6 Browser E2E, lint 0/0, typecheck/build успешны;
portable smoke прошёл дважды. Это исторические результаты, не новый прогон.
Отдельные отчёты этапов и старый Electron remediation-план доступны в истории Git;
незакрытые вопросы перенесены в OpenSpec index репозитория.

## Ручная приёмка Windows

На отдельной чистой Windows x64 без установленного Node, обычным пользователем:

- [ ] Распаковать ZIP, запустить GATE.exe; убедиться в отсутствии консоли Node.
- [ ] Проверить веб-форму первого пароля: создание, Unicode,
      повторное открытие без замены администратора; вход и опциональное запоминание.
- [ ] Проверить default browser, повторный запуск, меню состояния и открытие logs.
- [ ] Завершить только тестовый backend при работающем трее: stopped/error без auto-restart;
      перезапустить менеджер и проверить recovery на синтетической фикстуре.
- [ ] По отдельному согласию включить autostart, выйти/войти в Windows: один tray,
      без автозапуска игры/браузера/формы пароля; отключить и проверить удаление своей записи.
- [ ] Проверить перенос пути, независимый backup и [upgrade/rollback](PORTABLE_UPGRADE.md).
- [ ] Под другим пользователем проверить отказ старого DPAPI-секрета без молчаливого сброса.

Реальные установка/update/validate через SteamCMD, запуск/Query/логи, создание мира,
Sandbox и backup/restore на копиях настоящих saves требуют отдельного согласования.
Медленные uploads также не приняты. Ни health, ни Query не доказывают сохранение мира или
доступность игры из интернета. Windows-релиз пока не объявлен готовым.

## Проверки чистки документации

2026-12-28, после сокращения истории и исправления ссылок:

| Проверка                            | Результат                                                           |
| ----------------------------------- | ------------------------------------------------------------------- |
| `pnpm lint`                         | Успешно, 0 ошибок и 0 предупреждений                                |
| `pnpm typecheck`, `pnpm build`      | Успешно; прежнее предупреждение UI chunk 700.90 kB                  |
| `pnpm test`                         | 214/214, 30 файлов                                                  |
| `pnpm test:web`                     | Chromium, 6/6                                                       |
| `pnpm dist:portable`                | Успешно; прежние 4 deprecated production dependencies               |
| `pnpm test:portable -Archive <ZIP>` | Два smoke без системного Node PATH прошли                           |
| Локальные Markdown-ссылки           | В репозитории проверены файлы/якоря; в поставке — файлы, ошибок нет |
| Prettier затронутых Markdown        | Успешно                                                             |
| `pnpm format:check`                 | Код 1: прежние 53 незатронутых файла, без Markdown                  |

Проверенный ZIP: `dist/GATE-0.1.0-windows-x64-438aa02ccd144ce2bc1e80df38d42db8.zip`.
В поставке корневой README ссылается на единственное руководство `docs/PORTABLE_WINDOWS.md`,
а TESTING включён вместе с остальными руководствами. Исходный код приложения не менялся;
ручная Windows-приёмка и реальные игровые испытания не выполнялись.

## Этап 8: каталоги и веб-установка (2026-12-28)

Добавлены автоматические пути, запуск без обязательного backend.json, безопасный retry
частичной установки и удалены неработающие кнопки выбора папок. Browser E2E использует
отдельный test-only host с подменённым SteamCMD и запрещённым запуском игры: проверяет
готовый путь, отсутствие загрузки до клика, прогресс, отмену, ошибку, повтор и переход
к конфигурации без преждевременного закрытия мастера. Настоящий HTTP/SSE и ядро сохранены.
Проверки отказа записи используют подмену EACCES, не изменение ACL компьютера.

| Проверка                            | Результат                                                                                                                           |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint`                         | Успешно, 0 ошибок и 0 предупреждений                                                                                                |
| `pnpm typecheck`, `pnpm build`      | Успешно; прежнее предупреждение UI chunk, теперь 700.68 kB                                                                          |
| `pnpm test`                         | 228/228, 31 файл                                                                                                                    |
| `pnpm test:web`                     | Chromium, 7/7                                                                                                                       |
| `pnpm dist:portable`                | Успешно; прежние 4 deprecated production dependencies                                                                               |
| `pnpm test:portable -Archive <ZIP>` | Два smoke без системного Node PATH; пути server/backups рядом с EXE, а не config/data/cwd, до установки нет SteamCMD/игровых файлов |
| `pnpm format:check`                 | Код 1: прежние 53 незатронутых файла; затронутые файлы проверены отдельно                                                           |

Проверенный ZIP: `dist/GATE-0.1.0-windows-x64-42907f65c07242babc48b88183a6d4b2.zip`.
При добавлении smoke-assertions исправлено чтение settings.json как UTF-8 в Windows
PowerShell 5.1: системная ANSI-кодировка искажала кириллицу при сравнении путей.
Первый полный прогон обнаружил несовместимую старую тестовую фикстуру без метки владения;
она теперь явно моделирует ранее управляемую установку. Все итоговые прогоны выше успешны,
кроме известного общего долга Prettier. Архив собран до добавления этого итогового раздела.

Административный вход не изменялся. Этап 8 целиком не закрыт; ручная чистая Windows,
реальная загрузка depot/игра/saves, tray/autostart и upgrade/rollback остаются непроверенными.

## Проверки миграции документации (2026-12-28)

Фактический прогон на Windows x64, Node `v24.21.0`, pnpm `12.30.1`, ревизия
`fbbdbbf0ca19486b2ebed7d9fdd20d77980cb4c8`. Использованы только проектные временные fixtures;
игра, depot, реальные saves, настройки Windows и сети не использовались.

| Команда                                            | Результат                                                                              |
| -------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `pnpm typecheck`                                   | Успешно, exit 0                                                                        |
| `pnpm lint`                                        | Успешно, exit 0; 0 ошибок и 0 предупреждений                                           |
| `pnpm test`                                        | Успешно, exit 0; 228/228 тестов, 31 файл                                               |
| `pnpm build`                                       | Успешно, exit 0; Vite сообщил о chunk `index` 700.68 kB (warning >500 kB)              |
| `pnpm test:web`                                    | Успешно, exit 0; Chromium, 7/7                                                         |
| `pnpm format:check`                                | exit 1: глобальная проверка сообщила 204 файла; массовое форматирование не выполнялось |
| `pnpm exec prettier --check <затронутые Markdown>` | Успешно; все проверенные затронутые документы отформатированы                          |
| `pnpm dist:portable`                               | Успешно; тот же chunk warning, 4 deprecated packages и 9 доступных обновлений          |
| `pnpm test:portable -Archive <ZIP>`                | Успешно; два smoke без system Node в PATH, README + 7 guides проверены                 |

Проверенный артефакт: `dist/GATE-0.1.0-windows-x64-5db5d7c020ac417aa5ff191b751fb4a9.zip`.
Он собран до добавления итоговых строк этого отчёта; ZIP smoke подтверждает именно этот
проверенный артефакт, но архив не пересобирался после финального редактирования TESTING.
Использованы временные fixtures; OpenSpec и `.agents` в ZIP отсутствуют. Чистая Windows,
tray/autostart, upgrade/rollback и реальная игра/depot/saves остаются вне этой
автоматической приёмки. Этапы 7/8 и готовность Windows-релиза не закрыты.

## Linux/Docker work (2026-12-29)

Проверки выполнены в Windows workspace с временными каталогами тестов на `D:\gate-test-tmp`.
Это подтверждает Windows-side typecheck/lint/tests/build, но не заменяет Linux runtime.

| Проверка                                    | Результат                                                                                                                                           |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint`                                 | Успешно, 0 ошибок и предупреждений                                                                                                                  |
| `pnpm typecheck`                            | Успешно                                                                                                                                             |
| Vitest полный suite                         | 255 passed, 2 skipped; два Linux-only filesystem permission/symlink теста пропущены на Windows                                                      |
| `pnpm build`                                | Успешно; backend и web собраны, обычное предупреждение о крупном web chunk (>500 kB)                                                                |
| Prettier затронутых исходников/docs/Compose | Успешно; Dockerfile исключён из Prettier CLI из-за отсутствия parser                                                                                |
| `docker compose ... config`                 | Проверяется для LAN HTTP Compose-конфигурации                                                                                                       |
| Clean Docker image build                    | Чистая сборка до упрощения Compose прошла; повторная сборка после изменений дошла до export, но BuildKit завершился с snapshot `input/output error` |
| Linux secret owner/mode и Wine Query smoke  | Не выполнены в Linux runtime; игра/depot не запускались                                                                                             |

Поэтому OpenSpec задачи 2.1 и 4.3–4.5 остаются открытыми: Linux secret-file assertions требуют
отдельной проверки владельца/режима на реальном Linux volume, а backup-инструкции и полный
Query readiness smoke-test ещё не приняты. Ни один реальный игровой depot или сервер в этой
проверке не загружался/не запускался.

## Закрытие docker-server (2026-12-30)

По решению пользователя изменение архивируется с незавершёнными пунктами 2.1 и 4.3–4.5;
их отметки сохраняются открытыми. Пять delta-спецификаций перенесены в основные specs.
Новый прогон в Windows workspace:

- `openspec validate --specs`: 11 passed, 0 failed; предупреждение о длине требования сетевой конфигурации.
- `pnpm lint`: успешно, 0 ошибок и 0 предупреждений.
- `pnpm test`: 254 passed, 2 skipped, 36 файлов.
- `pnpm build`: успешно, включая `pnpm typecheck`; предупреждение web chunk 700.21 kB.

Linux/WSL, реальная игра/Query и Windows portable в этом прогоне не проверялись.
Архивация не подтверждает прохождение оставшихся проверок.

## Единая веб-настройка пароля (2026-12-30)

Удалены Windows-форма первого пароля и команда setup-admin приватного launcher-канала.
Первый пароль создаётся через HTTP/web на обеих платформах; запоминание устройства сохранено.
Тест built entry проверяет веб-настройку после launcher handshake, native smoke — отсутствие
автоматически созданного admin.json, channel tests — отказ прежней команды setup-admin.

- `pnpm lint`: успешно, 0 ошибок и предупреждений.
- `pnpm build`: успешно, включая typecheck; прежнее предупреждение web chunk 700.21 kB.
- `pnpm test`: два прогона с timeout 20 s теста лимита remembered devices;
  в каждом 249 passed, 1 failed, 2 skipped. Этот файл отдельно: 4/4 passed.
- `pnpm test --maxWorkers=2`: 250 passed, 2 skipped, 35 файлов; Linux-only проверки пропущены.
- `pnpm test:web`: 7/7, включая первый пароль и remembered login после restart/logout.
- `openspec validate --specs`: 11 passed; прежнее предупреждение о длинном сетевом требовании.
- `pnpm dist:portable`: сборка backend/web успешна, упаковка остановлена на offline deploy:
  в локальном pnpm store отсутствует tarball react-remove-scroll@2.7.2. Новый ZIP не собран,
  portable ZIP smoke не выполнен. Компиляция C# и native launcher smoke прошли в Vitest.

Проверки выполнены на Windows с временными fixtures; ручное открытие браузера из tray,
Linux runtime и реальная игра в этом прогоне не проверялись.

## ID запросов при LAN HTTP-доступе (2026-12-30)

Добавлен общий генератор UUID v4 для команд и загрузки файлов: при отсутствии
`crypto.randomUUID` используется `crypto.getRandomValues`, доступный в HTTP-контексте.
Регрессионный transport-тест проверяет отправку установки и сверку потерянного ответа
по тому же UUID без повторного POST. Browser installation-сценарий выполняется с
отключённым `crypto.randomUUID` и тестовым backend без скачивания игровых файлов.

- `pnpm lint`: успешно, 0 ошибок и предупреждений.
- `pnpm build`: успешно, включая typecheck; предупреждение web chunk 700.49 kB.
- `pnpm test --maxWorkers=2`: 254 passed, 2 skipped, 36 файлов; включая native/fallback UUID.
- `pnpm test:web`: 7/7, включая установку/отмену/повтор без `crypto.randomUUID`.
- `openspec validate --specs`: 11 passed, 0 failed; прежнее предупреждение о длинном сетевом требовании.

Проверки выполнены на Windows с временными fixtures. Docker CLI недоступен в текущем
окружении (`docker version` завершился ошибкой CommandNotFoundException), поэтому
Docker-образ не пересобирался; реальная установка SteamCMD в Linux не проверялась.
