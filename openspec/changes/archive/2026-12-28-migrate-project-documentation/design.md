# Design

## Context

Мотивация и границы изменения описаны в proposal.md. Исследовано состояние `dev` после
`b240b8d` (merge веб-версии), 2026-12-28. В OpenSpec нет основных спецификаций;
существующая документация уже описывает Node backend, браузер и native launcher.
Результаты испытаний взяты из docs/TESTING.md, новые прогоны на стадии предложения не выполнялись.

Исходная ревизия apply: `fbbdbbf0ca19486b2ebed7d9fdd20d77980cb4c8`, ветка
`feat/openspect`. Рабочая копия перед apply чистая. `git diff b240b8d HEAD --stat`
показывает только добавление OpenSpec/навыков и этого предложения: код, контракты и
исходные руководства не изменились. Навыки/конфигурация пользователя сохраняются.

Важные подтверждения из кода и инструментов:

- package.json содержит backend/web/portable команды, а не Electron-команды.
- src/shared/web-contracts.ts определяет явный HTTP allowlist и разделение игровых
  паролей/публичной конфигурации; web.password.change не меняет пароль администратора.
- src/backend/http/auth-routes.ts принимает пароль 12–256 символов без логина;
  AuthStore хранит scrypt-хеш, поддерживает первичную настройку, но не смену credentials.
- src/backend/managed-directories.ts сохраняет старые пути, подготавливает управляемые
  подпапки и проверяет разделение installation/backups/data/migration.
- scripts/build-portable.ps1 копирует семь явно перечисленных документов, в том числе
  HTTP_API и WINDOWS_SECRETS, и генерирует отдельный README для ZIP.
- AGENTS.md ссылается на docs/RESEARCH.md и docs/CODE_STYLE.md; CODE_STYLE предписывает
  обновлять CONTEXT/ROADMAP. Эти ссылки нельзя оставить после замены документов.

## Goals / Non-Goals

**Goals:**

- Первоначально описать обязательные контракты, уже присутствующие в реализации,
  с проверяемыми сценариями и указателями на код/тесты.
- Сохранить отдельно текущий контракт, будущие намерения и фактические свидетельства
  проверки: отсутствие ручной приёмки не означает отсутствие реализации.
- Уменьшить документацию без потери точных лимитов, условий совместимости, источников,
  инструкций восстановления и ограничений подтверждения.
- Сохранить работоспособность пользовательской документации вне репозитория, в portable ZIP.

**Non-Goals:**

- Менять src, native launcher, HTTP/API или форматы пользовательских данных.
- Решать admin/admin, реализовывать смену credentials, Linux, Docker, RCON или save-and-exit.
- Исправлять обнаруженные продуктовые дефекты или прежний долг форматирования.
- Повторять ручную приёмку, обращаться к настоящим saves, скачивать depot, запускать игру,
  менять ОС/сеть или публиковать релиз.
- Переписывать установленные пользователем навыки .agents либо историю Git.

## Decisions

### 1. Первоначальная база без функциональных delta-specs

Это документальная миграция с `skip_specs: true`: её planning artifacts не содержат
папку specs с искусственными требованиями к новым возможностям. При apply создаются
обычные основные документы `openspec/specs/<capability>/spec.md` с Purpose, Requirements,
Requirement и Scenario; при archive не ожидается слияние delta-specs.

В основных требованиях фиксируется обязательное поведение, а не случайные детали кода
или существующие ошибки. Имена внутренних классов и структура файлов приводятся в
разделе свидетельств/ссылок, не становятся обязательной архитектурой продукта.
Если при сверке обнаружится существенное противоречие документа и кода, не исправлять
код и не объявлять дефект нормой: сохранить расхождение в очереди и остановить перенос
спорного требования до уточнения. Новых навыков или custom schema для миграции не требуется.

Альтернативы: копирование файлов под новым каталогом сохраняет смешение смыслов;
создание delta с новыми продуктовыми требованиями изменило бы согласованный объём.

### 2. Десять устойчивых областей вместо копирования документов

Для каждого основного spec обязательны сценарии успеха и существенного отказа,
условия совместимости/ограничения и ссылки на существующие свидетельства проверки.
Сценарий описывает ожидаемое поведение; он не означает, что соответствующее испытание выполнено.

| Основная спецификация | Переносимое содержание                                                                                                                                                            | Проверяемые опоры                                                                                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| backend-runtime       | Владение системными операциями, lock/executor, data guard, drain и независимость жизни игры от браузера/выхода менеджера                                                          | ARCHITECTURE, BACKEND; src/main/commands/executor.ts, src/main/runtime.ts; backend-runtime/commands/backend-entry tests                                                  |
| http-api              | Allowlist, Host/Origin/Fetch Metadata/CSP, CSRF/session/instance, requestId/dedup, bounded operations/SSE и файловый транспорт с точными лимитами                                 | HTTP_API; src/shared/web-contracts.ts, src/backend/http; http-api/http-events/http-operations/http-transfers/web-client tests                                            |
| administrator-auth    | Native setup и setup-token, вход только по паролю, сессия 8 часов, remembered-device 30 дней, logout/отзыв, хеширование и запрет сброса существующего администратора              | HTTP_API, WEB_UI, PORTABLE_WINDOWS; auth-store/auth-routes/native-admin/remembered-devices; профильные тесты                                                             |
| server-installation   | Автоматические пути, явные/сохранённые пути и legacy fallback, явная установка без запуска игры, прогресс/отмена/retry, владение частичной установкой и запрет неизвестных файлов | BACKEND, WEB_UI, выполненная часть этапа 8; managed-directories, installation-target, steamcmd; managed-directories/web-installation/steamcmd/browser installation tests |
| server-lifecycle      | Query вместо spawn, идентичность exe/PID/время, recovery без старой readiness, чужой процесс, restart/backoff, force-stop и предупреждение без гарантии save                      | ARCHITECTURE, KNOWN_LIMITATIONS; server/monitoring/process-driver; process/monitoring/restart-scheduler/windows-process/browser-actions tests                            |
| configuration-storage | Settings v2, ревизии/atomic/backup, неизвестные INI-строки/внешние правки, секрет игры и SECRET_LOCKED, DPAPI CurrentUser, copy-only migration и future-format refusal            | ARCHITECTURE, BACKEND, WINDOWS_SECRETS; settings/configuration/adapters/windows; settings-v2/settings-migration/configuration/dpapi tests                                |
| worlds-backups        | Операции с мирами, консистентность только при остановленной игре, предварительный backup, ZIP/CRC/пути/ссылки и восстановление со staging                                         | ARCHITECTURE, WEB_UI, HTTP_API; worlds/backups/infra; storage/backend-runtime/http-transfers/browser tests                                                               |
| browser-client        | Snapshot/SSE/reconnect без replay mutation, защита грязных форм, повторный вход, confirmed действия, импорт байтов вместо клиентских путей                                        | WEB_UI, HTTP_API; renderer/src/client, hooks/stores; web-client/browser-actions/browser tests                                                                            |
| windows-portable      | Состав ZIP, bundled Node, приватный handshake и health instance, single instance, tray/autostart и ограничения переноса/обновления/отката                                         | PORTABLE_WINDOWS, PORTABLE_UPGRADE; windows, launcher-channel, build-portable; native/entry/portable smoke                                                               |
| network-integration   | UDP conflicts, Query/неполные данные игроков, принадлежащие приложению UPnP-правила и TTL/renewal, отсутствие гарантий WAN/CG-NAT/Firewall                                        | RESEARCH, KNOWN_LIMITATIONS; abiotic/network; upnp/network-page/core tests                                                                                               |

Общую политику описывает владеющий раздел: http-api — безопасность транспорта и
семантика доставки; administrator-auth — credentials/устройства/сессии; browser-client —
наблюдаемое UI-поведение. Файловый HTTP-транспорт не дублирует правила владения архивами
из worlds-backups. Перекрёстные ссылки заменяют повторение полного контракта.

### 3. Состояние реализации и подтверждение испытаниями независимы

В spec приводятся ссылки на реализацию и существующие тесты. docs/TESTING.md остаётся
единственным местом полных матриц проверки и датированных результатов; числа тестов
не дублируются в каждом spec или в навигационном индексе.

Исторические результаты 2026-12-28 сохраняются с командами, окружением, checked ZIP,
предупреждениями и границами mocks. Результаты миграции записываются отдельным новым
разделом, только после реального выполнения команд. Известный format:check exit 1
не переименовывается в успешную проверку.

Ручная clean-Windows приёмка, tray/autostart, другой пользователь DPAPI, upgrade/rollback,
реальная игра/depot/saves, proxy/WAN и slow uploads остаются открытыми. Критерии приёмки
не отмечаются выполненными из-за создания spec, наличия теста или archive этой миграции.

Альтернатива — общий флаг «готово» — скрывает разницу между реализацией и испытанием
в целевом окружении и потому отвергнута.

### 4. Будущие решения и ограничения не становятся текущими возможностями

openspec/README.md содержит навигацию и отдельную очередь, не параллельный набор specs:

- Ближайшее функциональное решение: изменение данных администратора, текущий пароль,
  атомарность, отзыв сессий/remembered devices, совместимость и открытый выбор первого входа.
  Сохранить вариант admin/admin как несогласованный вариант, включая условия локального
  доступа/reverse proxy, а не автоматически принять или вычеркнуть его.
- Отложенный этап Linux/Wine/Docker: сохранить условия начала и конкретные ограничения
  Wine identity, external SecretStorage, непривилегированного runtime, volumes/ports,
  SIGTERM/PID 1, backup, UPnP и отдельной ARM64-матрицы из WEB_MIGRATION_PLAN.
- Технический долг: сохранить очередь ROADMAP с оговоркой о перепроверке старого ревью;
  неизвестный статус retention/ZIP coverage не объявлять доказанным отсутствием защиты.
- Вне текущей поставки: service/updater/подпись/macOS и прочие явно отложенные направления.

Возможности, не подтверждённые источниками игры, описываются как ограничения приложения:
оно не реализует и не обещает RCON, баны или безопасный save-and-exit. Отсутствие механизма
в прочитанных источниках не превращается в универсальное утверждение о невозможности.
Даты изучения и степень достоверности первичных/сторонних источников сохраняются.

Альтернатива — сразу создать proposals на все старые пункты — выглядит как утверждение
их приоритета и согласованности; в этой миграции такие изменения не создаются.

### 5. Сокращённые руководства и явная карта удаления

README остаётся точкой входа пользователя и разработчика. openspec/README.md — точкой
входа в требования и будущую работу. Небольшой docs остаётся для инструкций, свидетельств
и источников; OpenSpec CLI не требуется конечному пользователю.

| Исходник                                                         | Итог после apply                                                                                                                                                                |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CONTEXT.md                                                       | Текущее поведение → основные specs; очередь/условия → openspec/README; исторические результаты → TESTING. Затем удалить                                                         |
| ROADMAP.md                                                       | Открытая приёмка → TESTING; будущие направления/технический долг → openspec/README. Затем удалить                                                                               |
| docs/WEB_MIGRATION_PLAN.md                                       | Выполненное → baseline specs; незавершённое → очередь с сохранением требований и условий. Затем удалить                                                                         |
| docs/ARCHITECTURE.md                                             | Контракты → baseline specs; полезная схема слоёв/ссылки на код → раздел разработчика BACKEND. Затем удалить                                                                     |
| docs/HTTP_API.md                                                 | Полный нормативный контракт и лимиты → http-api/administrator-auth; примеры запросов и настройка proxy → справочный раздел BACKEND. Затем удалить                               |
| docs/WINDOWS_SECRETS.md                                          | Контракты → configuration-storage; Microsoft URL/дата/границы источников → RESEARCH; диагностика и предупреждения → BACKEND/PORTABLE_UPGRADE. Затем удалить                     |
| docs/KNOWN_LIMITATIONS.md                                        | Ограничения → владеющие specs; важные пользовательские предупреждения → PORTABLE_WINDOWS/WEB_UI; неподтверждённые факты → RESEARCH; открытые испытания → TESTING. Затем удалить |
| docs/BACKEND.md                                                  | Оставить руководство разработчика/оператора с запуском, локальной конфигурацией, migration, техническими примерами API/proxy/секретов, не второй полный нормативный контракт    |
| docs/WEB_UI.md                                                   | Оставить краткое пользовательское руководство по входу, установке, формам, остановке, импорту/экспорту                                                                          |
| docs/PORTABLE_WINDOWS.md, docs/PORTABLE_UPGRADE.md               | Оставить автономные инструкции запуска, переноса, независимого backup и отката с предупреждениями                                                                               |
| docs/RESEARCH.md, docs/TESTING.md, docs/CODE_STYLE.md, AGENTS.md | Сохранить назначения; обновить навигацию/процесс работы без ослабления правил и без дублирования их в каждом spec                                                               |

Итого остаются семь файлов docs; десять основных specs не копируют руководства целиком.
Перед удалением нужен аудит по разделам: для каждого уникального ограничения, лимита,
совместимости, инструкции или свидетельства указать новое место. Эта таблица определяет
назначения; отсутствующая при выполнении строка покрытия блокирует удаление исходника.
Исторический шум можно оставить в Git, но не единственные источники действующих требований.

### 6. Portable остаётся автономным

Новый список копирования: BACKEND, WEB_UI, PORTABLE_WINDOWS, PORTABLE_UPGRADE, RESEARCH,
TESTING и CODE_STYLE. Последние два справочных документа сохраняют рабочие ссылки
на источники/проверки при включении в ZIP. Корневой README ZIP по-прежнему ведёт в
docs/PORTABLE_WINDOWS.md; схема каталога приложения и runtime не меняются.

Руководства, попадающие в ZIP, используют относительные ссылки только на поставляемые
документы; ссылки на репозиторные specs/исходники не должны оставаться неработающими
локальными ссылками. Имена исходных файлов могут быть обычным текстом. Полезные
пользователю предупреждения и инструкции не заменяются ссылкой на непоставляемый OpenSpec.
Основные specs могут ссылаться на docs и код репозитория, но .agents, openspec/changes
и OpenSpec CLI в ZIP не включаются. Нормативный текст не генерируется из дублирующего шаблона.

Альтернатива — просто удалить отсутствующие файлы из copy-list — делает сборку успешной,
но теряет инструкции и ссылки, поэтому необходима отдельная проверка содержимого архива.

## Risks / Trade-offs

- [Неявно принять admin/admin или другой будущий контракт] → сохранить текущее поведение
  baseline, а несогласованное решение — явно отделённым пунктом очереди.
- [Превратить оговорку о доказательствах в гарантию] → сохранять слова «подтверждено
  источником», «имитация», «не проверено» и независимые статусы приёмки.
- [Стандартизировать дефект при переписывании кода в SHALL] → сверять код, тесты и
  документацию; существенное расхождение фиксировать, не решать молча.
- [Потерять числовые лимиты API или частные условия совместимости] → аудит разделов,
  единый владелец требования и сценарии граничного отказа.
- [Появится новый второй ROADMAP] → в индексе только очередь, зависимости и ссылки;
  полные текущие требования — исключительно в baseline specs.
- [Сломать packaged-документацию] → сначала изменить руководства/copy-list, затем
  проверить локальные ссылки репозитория и отдельного ZIP, после этого удалить исходники.
- [Разрастётся миграция] → изменение ограничено документацией и списком packaged guides;
  обнаруженные дефекты и массовый Prettier не исправляются в этом change.

## Migration Plan

1. Проверить, что исходная база и контракты не изменились после исследования; сохранить
   ссылки на исходные разделы и состояния приёмки в рабочем аудите покрытия.
2. Подготовить десять baseline specs по карте выше; валидировать структуру OpenSpec,
   ссылки и соответствие примерам из существующих тестов, не выполняя игру.
3. Создать индекс/очередь, сократить семь сохраняемых руководств, перенести источники
   DPAPI и полные исторические свидетельства, обновить README/правила навигации.
4. Адаптировать только список packaged guides в build-portable; проверить покрытие
   переноса и удалить семь заменённых документов. Не очищать пользовательские изменения.
5. Выполнить OpenSpec strict validation, Prettier затронутых файлов, проверку ссылок,
   typecheck/lint/tests/build/Browser E2E. Затем отдельно выполнить portable build/smoke
   и проверить ссылки в распакованной поставке. Зафиксировать фактические результаты.
6. Миграция документации завершена только после полноты переноса и проверки поставки.
   Это не завершает этап 7/8, не закрывает ручную приёмку и не разрешает публикацию.

Откат — отдельное адресное изменение только файлов этой миграции: восстановить удалённые
руководства из исходного коммита, прежние ссылки и copy-list вместе; новые baseline docs
сохранить либо удалить по согласованному решению. Не использовать hard reset и не откатывать
чужую работу. Ни миграция, ни её откат не меняют игру, credentials или пользовательские данные.

## Аудит переноса разделов

Исходники — файлы ревизии `fbbdbbf`. Это карта назначения, не отметка выполненной
приёмки. Полнота каждой группы проверяется перед закрытием соответствующих задач;
удаление разрешается только после сверки всех назначений с созданным содержимым.
Пути specs ниже относительны openspec/specs; названия исходных файлов исторические.

| Исходный документ и раздел                    | Категория                       | Назначение и сохраняемые детали                                                                                                                                                                                                  |
| --------------------------------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CONTEXT: Текущее состояние                    | Текущий контракт                | Десять specs: Windows backend/browser/native, executor, Query/force-stop, settings/INI/DPAPI, HTTP/SSE, native/token/remember, automatic paths; отсутствие web folder picker                                                     |
| CONTEXT: Что дальше                           | Будущее / приёмка               | openspec/README: этапы/credentials/Linux; TESTING: clean Windows/autostart/другой пользователь/upgrade; AGENTS: запреты без согласия                                                                                             |
| CONTEXT: Где искать подробности               | Навигация / история             | README и openspec/README; TESTING сохраняет историю проверок; старые отчёты доступны в Git                                                                                                                                       |
| ROADMAP: Ближайшие этапы                      | Текущий / будущее / приёмка     | Baseline specs для выполненного; openspec/README: этап 8 неполон, admin/admin не согласован, Linux только после условий; TESTING: этап 7/игра/saves не приняты, релиз не опубликован                                             |
| ROADMAP: Технический долг                     | Будущее / неизвестно            | openspec/README: все пункты Prettier/chunk/deprecated/peer, EN/error/loading/notifications, PowerShell/SecretStorage/inspection/world lists/already-up-to-date, retention/ZIP, portable size, proxy/uploads                      |
| ROADMAP: Вне поставки                         | Ограничение / будущее           | openspec/README: service/updater/signing/macOS/ARM64; server-lifecycle/network/RESEARCH: не обещать RCON/баны/save/WAN                                                                                                           |
| WEB_MIGRATION_PLAN: Границы                   | Текущий / вне объёма            | backend-runtime/windows-portable и openspec/README: одна установка, backend-владелец, не менять язык backend/роли/плагины/UI stack при переносе; service/macOS/ARM64 отдельно                                                    |
| WEB_MIGRATION_PLAN: Этап 7                    | Свидетельство / приёмка         | TESTING: выполненные автоматические проверки без статуса ручной clean-Windows приёмки; publication только отдельно                                                                                                               |
| WEB_MIGRATION_PLAN: Этап 8, каталоги          | Текущий контракт                | server-installation: server/steamcmd/backups/data, entry-based base, создание/проверки, явная загрузка/отдельный старт, пути/права/links/unknown files/legacy compatibility                                                      |
| WEB_MIGRATION_PLAN: Этап 8, администратор     | Будущее / текущие защиты        | openspec/README: полностью сохранить вариант admin/admin, local-only включая proxy, current-password/atomic/revoke/migration; administrator-auth/http-api: уже существующие hashing/rate-limit/cookies/CSRF, не сбрасывать admin |
| WEB_MIGRATION_PLAN: Этап 8, проверки/сценарий | Свидетельство / будущее         | TESTING: mock paths/cancel/error/retry и незакрытая ручная приёмка; openspec/README: целевой простой запуск и будущие auth acceptance criteria без отметок ready                                                                 |
| WEB_MIGRATION_PLAN: Этап 9                    | Будущее                         | openspec/README: все пункты Wine process identity/SteamCMD/case/UID/GID/links/atomic/nonprivileged/volumes/Compose/TCP-UDP/health/restart/stop/PID1/SecretStorage/UPnP/logs/CI/ARM64; сохранение не гарантируется                |
| WEB_MIGRATION_PLAN: Порядок/согласие          | Процесс                         | AGENTS, CODE_STYLE, TESTING: проверки после этапа, остановка, отдельное согласие на depot/игру/saves/ОС/сеть                                                                                                                     |
| ARCHITECTURE: Слои и зависимости              | Текущий контракт / справка      | backend-runtime/http-api: границы system/UI/shared, legacy DesktopActions не публичный транспорт; BACKEND: фактическая схема каталогов, исторические имена main/renderer                                                         |
| ARCHITECTURE: Автоматические пути             | Текущий контракт                | server-installation: legacy fallback, exact subfolder exemptions, marker retry, unique Steam staging без overwrite                                                                                                               |
| ARCHITECTURE: Команды и состояние             | Текущий контракт                | backend-runtime/server-lifecycle: lock/stopped checks/read-cancel/shutdown, отдельный InstallProgress, Query/identity/recovery/force-stop                                                                                        |
| ARCHITECTURE: HTTP и браузер                  | Текущий контракт                | http-api/administrator-auth/browser-client: auth/security/instance/cookies/remember, dedup/replay/resync/drafts/confirmed, staging/download session/cleanup                                                                      |
| ARCHITECTURE: Данные и секреты                | Текущий контракт                | configuration-storage/worlds-backups: revisions/backup/corruption/future/INI/CRC, provider envelope/DPAPI/stdin, copy-only legacy migration                                                                                      |
| ARCHITECTURE: Launcher/сборка/завершение      | Текущий контракт                | windows-portable/backend-runtime: private token/health/single instance/HKCU consent/bundled Node/drain; браузер/выход не останавливают и не сохраняют игру                                                                       |
| ARCHITECTURE: Проверки/ограничения            | Свидетельство / приёмка         | TESTING: fixtures/real PowerShell vs real game not run; openspec/README: Linux/Wine/Docker отложены                                                                                                                              |
| HTTP_API: Запуск/первичная настройка          | Текущий контракт / инструкция   | http-api/administrator-auth: loopback/busy port, token/native/12–256/scrypt/exclusive create/corrupt refusal/ACL; BACKEND: JSON examples and native vs standalone                                                                |
| HTTP_API: Сессии и ограничения                | Текущий контракт                | administrator-auth: 8h/30d/32 sessions/32 devices/hash/origin/admin binding/logout/expiry/global 5/min; http-api: 64KiB/15s/no-store/no secrets; BACKEND: операторский отзыв remembered devices без удаления admin               |
| HTTP_API: Реестр/выполнение                   | Текущий контракт                | http-api: health/read/commands/operations/requests/cancel routes, UUID/202/instance, dedup/409, 1000 ops/16MiB/slot cancellation/BUSY; server-installation: directory backend-only/new request retry                             |
| HTTP_API: Пароль/подтверждения                | Текущий контракт                | configuration-storage: public password flags/keep/replace/clear/revision; server-lifecycle/worlds-backups: confirmed, stopped, backup-before-destruction; BACKEND: request examples                                              |
| HTTP_API: Файловый обмен                      | Текущий контракт                | http-api: binary/JSON/one-time download, X-Request-ID, 2MiB/256MiB/8 staging/5min/2GiB/120s-vs-15s, per-session/stream checks/marked cleanup; worlds-backups: archive semantics; TESTING: slow-WAN gap                           |
| HTTP_API: Snapshot/SSE                        | Текущий контракт                | http-api/browser-client: snapshot before cursor, logs watermark, Last-Event-ID, 15s heartbeat, 256frames/1MiB, 16 streams, session recheck/backpressure/logout/drain                                                             |
| HTTP_API: Явный удалённый доступ              | Контракт / инструкция / приёмка | http-api: origin/allowRemote/HTTPS/no Forwarded bypass; BACKEND: exact Host/no SSE buffer/TLS/firewall/log guidance; TESTING: proxy/WAN не приняты                                                                               |
| WINDOWS_SECRETS: API/границы/источники        | Контракт / источник / приёмка   | configuration-storage: DPAPI CurrentUser/без своего ключа; RESEARCH: оба Microsoft URL/2026-12-27/профиль; TESTING: другая учётка/service/profile/clean Windows не испытаны                                                      |
| WINDOWS_SECRETS: Реализация/ресурсы           | Контракт / справка              | configuration-storage: provider id/optional entropy/helper stdin/no argv/env/temp/plaintext/bounded IO/timeout/availability-vs-decrypt; BACKEND: resource/helper diagnostics; TESTING: resource bytes/cyrillic fixture           |
| WINDOWS_SECRETS: Формат/совместимость         | Текущий контракт                | configuration-storage: envelope/passwordRequired/serialized empty password/SECRET_LOCKED, legacy safeStorage не decrypt DPAPI, migration требует новый пароль                                                                    |
| WINDOWS_SECRETS: Будущий Linux                | Будущее                         | openspec/README: отдельный provider, key извне protected file/secret, не рядом с ciphertext, не plaintext в settings, ещё не реализован                                                                                          |
| KNOWN_LIMITATIONS: Save/graceful/force-stop   | Ограничение / приёмка           | server-lifecycle: подтверждение/identity/GRACEFUL_UNCONFIRMED/no guaranteed save; PORTABLE_WINDOWS/WEB_UI: Force World Save warning; RESEARCH: Ctrl events/спорное autosave; TESTING: real stop не испытывался                   |
| KNOWN_LIMITATIONS: Пауза                      | Ограничение / источник          | network-integration/RESEARCH: приложение не управляет паузой, отсутствие настройки в изученных источниках, community timers не гарантия                                                                                          |
| KNOWN_LIMITATIONS: Консоль/безопасность       | Текущий контракт / приёмка      | server-lifecycle/backend-runtime/http-api: shell:false/identity/typed inputs/redaction, hidden launch без newconsole; RESEARCH/TESTING: реальные окно/игровые логи ещё не проверены                                              |
| KNOWN_LIMITATIONS: Приёмка Windows            | Свидетельство / будущее         | windows-portable/TESTING: no Electron/bundled Node/fixtures vs clean Windows; openspec/README: proxy/Linux/service/updater/signing/format/chunk долги                                                                            |

Исторические абсолютные имена ZIP и числовые результаты остаются в TESTING; в основных
specs перечисляются сценарии и ссылки на реализацию/тесты, а не новые обещания прохождения.

Проверка группы 2: backend-runtime/http-api/administrator-auth созданы и каждый прошёл
strict validation. Владельцы контрактов разделены согласно решению 2; перенесены маршруты,
лимиты HTTP/operations/SSE/transfers и условия auth, runtime/guard/drain. Все строки
аудита этой группы сверены с исходниками; сценарии credentials не подменены игровым паролем.

Проверка группы 3: server-installation/server-lifecycle/configuration-storage/worlds-backups
прошли strict validation. Источники и код сверены для exact path exemptions/legacy paths,
retry marker, Query/identity/backoff, DPAPI/migration, CRC/duplicates/encryption и staging swap.
HTTP владеет только транспортными лимитами; семантика данных описана в двух data specs.
Новый формат или изменение src не потребовались. Полнота retention/ZIP coverage не объявлена доказанной.

Проверка группы 4.1: browser-client прошёл strict validation. Перенесены snapshot/SSE
resynchronization, запрет replay мутаций, защита грязных форм между вкладками и при повторном
входе, подтверждения и импорт содержимого вместо клиентского пути; закрытие вкладки не
объявлено гарантией сохранения черновика. Сверены ссылки на renderer client/hooks/store и
Browser E2E/client tests; реализации не менялись.

Проверка группы 4.2: windows-portable прошёл strict validation. Описаны состав portable,
bundled Node, приватный handshake/health instance, single-instance, tray/autostart,
разделение пользовательских данных, DPAPI и отдельные upgrade/rollback копии. Сверены
launcher/build scripts и launcher-channel/backend-entry/portable smoke tests; smoke не
объявлен приёмкой чистой Windows или tray/autostart.

Проверка группы 4.3: network-integration прошёл strict validation. Сверены UDP проверки,
Query/A2S_PLAYER оговорки и UPnP ownership/TTL 120 s/renewal 60 s с исходниками,
симуляционными upnp tests и датированным RESEARCH. Нет заявления о проверенной WAN,
Firewall, CG-NAT или NAT-PMP поддержке.

Проверка группы 4: `openspec list --specs --json` перечисляет все десять областей,
`openspec validate --specs --strict` завершился 10/10, локальные файловые Markdown-ссылки
specs разрешаются. Проверены назначенные аудитом текущие контракты, источники и ссылки на
испытания; будущая очередь решений в specs не смешана с baseline поведением.

Проверка 5.1: `openspec/README.md` ведёт к десяти specs и сохраняет открытые пункты
CONTEXT/ROADMAP/WEB_MIGRATION_PLAN: этап 7/8 и credentials/admin-admin расхождение,
условия и перечень Linux/Wine/Docker, технический долг, внеобъёмные направления и
ограничения отдельных согласий. Очередь явно не является текущей спецификацией.

Проверка 5.2: существующие датированные результаты в `docs/TESTING.md` сохранены как
исторические, вместе с командами, mock-границами, checked ZIP, format:check debt и
открытой матрицей ручной/реальной приёмки. Этапы 7/8 не закрыты; новую проверку этот
перенос документации не заявляет. Навигация на roadmap заменена ссылкой на OpenSpec index.

Проверка 5.3: Microsoft ProtectedData/DataProtectionScope URL и дата чтения 2026-12-27
перенесены в RESEARCH с разделением документированного API и фактически не испытанной
совместимости учёток/службы/профиля/чистой Windows. Первичные игровые, сторонние и
Microsoft источники, а также оговорки KNOWN_LIMITATIONS сохранены без расширения выводов.

Проверка 5.4: локальные файлы и heading anchors всех десяти specs и OpenSpec index
разрешаются. Историческая автоматическая проверка отделена от незакрытых Windows/игровых/
proxy сценариев; условия отдельного согласия на depot, игру, saves, ОС/сеть и публикацию
сохранены в очереди/TESTING/AGENTS, действий за их пределами не выполнялось.

Проверка 6.1: BACKEND сокращён до запуска, локальной конфигурации/миграции, краткой карты
слоёв, HTTP/proxy примеров и DPAPI диагностики. Скрипты/параметры сверены с package.json и
backend configuration schema; нормативные маршруты и лимиты не копируются, локальные ссылки
ведут на сохраняемые packaged guides.

Проверка 6.2: WEB_UI, PORTABLE_WINDOWS и PORTABLE_UPGRADE сокращены до пользовательских
шагов запуска/установки/обновления/rollback. Предупреждения Force World Save, независимые
backup, DPAPI и не принятая clean-Windows сохранены; ссылки HTTP_API удалены. Все локальные
ссылки ведут на сохраняемые packaged guides; нет обещания admin/admin, arbitrary folder picker
или save-and-exit.

Проверка 6.3: README ведёт на OpenSpec index и сохраняемые guides/TESTING; CODE_STYLE
указывает на `openspec/specs/`, `openspec/changes/` и TESTING вместо удаляемых CONTEXT/ROADMAP.
AGENTS не требовал изменений: все его текущие security/safety ограничения остаются актуальны.

Проверка 6.4: `scripts/build-portable.ps1` копирует BACKEND, WEB_UI, PORTABLE_WINDOWS,
PORTABLE_UPGRADE, RESEARCH, TESTING и CODE_STYLE; все исходники существуют, сгенерированный
ZIP README ведёт на `docs/PORTABLE_WINDOWS.md`. Другие части скрипта и состав приложения не менялись.

Проверка 6.5: аудит назначений разделов переноса сверен с созданными specs, TESTING, RESEARCH,
index и сокращёнными guides; изменённые Markdown прошли targeted Prettier. Все локальные
ссылки packaged guides ведут только на поставляемые guides и их проверенные файлы/якоря;
ссылок на будущие удалённые документы, OpenSpec, исходники или AGENTS в ZIP не осталось.

Проверка 7.1: удалены только семь перечисленных исходников после аудита. Активные README,
docs, scripts и AGENTS не ссылаются на их файлы; упоминания в change artifacts остаются
исторической записью переноса, а не навигацией.

Проверка 7.2: `openspec validate --all --strict` — 11/11; Prettier check изменённых
Markdown — успешно; локальные Markdown-файлы и heading anchors — 36 файлов, без ошибок;
`git diff --check` — успешно (Git сообщил только ожидаемую LF→CRLF нормализацию). В diff
нет `src/**`, `windows/**`, зависимостей или пользовательских данных; `skip_specs` принят
валидатором, каталог delta-specs у change отсутствует.

Проверка 7.3: на Windows x64 / Node v24.21.0 / pnpm 12.30.1, HEAD `fbbdbbf` typecheck,
lint (0/0), test (228/228), build и test:web (7/7) успешны. Vite сообщил chunk 700.68 kB.
Global format:check вернул 1 и перечислил 204 файла; затронутые Markdown прошли targeted
Prettier, незатронутые файлы массово не форматировались. Фактические результаты записаны
отдельным разделом TESTING, исторические отчёты не заменены.

Проверка 7.4: `pnpm dist:portable` собрал `dist/GATE-0.1.0-windows-x64-5db5d7c020ac417aa5ff191b751fb4a9.zip`; `pnpm test:portable -Archive <этот ZIP>` прошёл два smoke. Распакованная временная фикстура содержит README и все семь guides, их локальные Markdown links/anchors разрешаются; openspec/.agents отсутствуют. Игра, depot, реестр и сетевые настройки не затрагивались. ZIP собран до итогового раздела TESTING.

Проверка 7.5: итоговый раздел TESTING содержит окружение, ревизию, команды/exit outcomes,
portable ZIP, ограничения фикстур и явную отметку о сборке ZIP до финальной записи отчёта.
После записи targeted Prettier, `openspec validate --all --strict` (11/11), ссылки/якоря
36 Markdown files и `git diff --check` успешны. Windows/manual/release readiness не заявлена.
