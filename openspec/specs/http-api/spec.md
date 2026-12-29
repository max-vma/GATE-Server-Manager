# http-api

## Purpose

Фиксирует транспортный контракт между браузером и backend: ограниченный HTTP API,
проверки происхождения/сессии, асинхронные операции, SSE и файловый обмен. Правила
credentials и содержимого игровых данных принадлежат отдельным спецификациям.

## Requirements

### Requirement: Explicit same-origin API

Backend SHALL публиковать только типизированный allowlist web-contracts, не desktop
диалоги, произвольные пути/команды ОС или внутренние getters с паролями. По умолчанию
слушается 127.0.0.1:3210; занятый порт приводит к отказу, не присоединению к чужой панели.
Fastify раздаёт API и out/web с одного origin; при отсутствии web backend может быть
API-only. CORS не включается, CSP остаётся включённой.

#### Scenario: Unpublished operation

- **WHEN** клиент вызывает desktop getter или произвольную команду ОС
- **THEN** операция отсутствует в публичном allowlist и не выполняется

### Requirement: Request origin and diagnostic boundaries

Каждый запрос SHALL проверять Host: localhost, loopback или частный LAN IPv4 на настроенном
HTTP-порту. Предоставленный Origin должен точно совпадать с HTTP origin этого Host,
а POST требует Origin обязательно. Cross-site Fetch Metadata отклоняются. Ошибки не
раскрывают stack, секреты или внутренние подробности; ответы имеют Cache-Control:no-store.
Тела/заголовки запросов не журналируются. Общий JSON-лимит — 64 KiB, request timeout — 15 s.

#### Scenario: Untrusted origin or arbitrary operation

- **WHEN** клиент подменяет Host/Origin, приходит cross-site или вызывает неопубликованную команду
- **THEN** запрос отклоняется, системная операция не выполняется

#### Scenario: Remote listener configuration

- **WHEN** оператор включает 0.0.0.0
- **THEN** панель доступна по HTTP в доверенной LAN с проверками Host/Origin;
  предварительно задавать LAN IPv4 не требуется

### Requirement: Authenticated mutations bound to runtime

Все защищённые чтения SHALL требовать действующую сессию. POST команд, файловых операций
и отмены требуют её CSRF token и текущий X-GATE-Instance; аутентификационные маршруты
имеют собственные условия из administrator-auth. После restart прежний instance
отклоняется с INSTANCE_CHANGED (409); cookies не дают обхода CSRF/instance.

#### Scenario: Stale runtime or missing CSRF

- **WHEN** mutation отправлена без CSRF либо с instance до рестарта
- **THEN** запрос отклоняется до выполнения команды

### Requirement: Typed operation protocol

HTTP SHALL поддерживать следующие маршруты; read/mutation/cancellable задаются реестром.

#### Scenario: Published request and response shapes

- **WHEN** авторизованный клиент использует опубликованный маршрут
- **THEN** запрос и ответ соответствуют следующему контракту

| Маршрут                         | Контракт                                                                                                                                                |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET /health                     | Без сессии, с Host check: service=gate-backend, ready=true, instance UUID; это готовность backend, не игры и не аутентификация private launcher channel |
| GET /api/read/:command          | Result для read-команды, не запуск mutation                                                                                                             |
| POST /api/commands/:command     | requestId UUID и необязательный input; для void input опускается; 202 с instance и operation                                                            |
| GET /api/operations/:id         | Текущая операция по UUID                                                                                                                                |
| GET /api/requests/:id           | Результат по исходному requestId, включая потерянный ответ                                                                                              |
| POST /api/operations/:id/cancel | Новый requestId UUID; только установка/update/validate; не отменяет другую или уже завершённую операцию                                                 |

Operation содержит id/requestId/command/status/cancellable и итоговый result;
status — running/succeeded/failed. SteamCMD отдаёт текущий и сохранённый финальный progress.
Отказ принятия — HTTP 400/401/403/404/409/413/429, отказ принятой команды — operation.result;
принятая операция ещё может получить BUSY. Ошибки сохраняют code, но получают нейтральное
message и пустые details. Закрытие вкладки/соединения не отменяет принятую операцию.

#### Scenario: Cancellation of completed installation

- **WHEN** команда отмены нацелена на уже завершённую установку
- **THEN** другая текущая установка не отменяется

### Requirement: Bounded deduplication without automatic replay

В одном runtime одинаковые requestId и нормализованный вход SHALL возвращать ту же
операцию; другой вход с тем же id даёт REQUEST_CONFLICT (409). Сохраняется SHA-256
отпечаток входа, не plaintext-пароль.

#### Scenario: Conflicting request identifier

- **WHEN** requestId повторяется с другим нормализованным входом
- **THEN** возвращается REQUEST_CONFLICT, новая операция не создаётся

### Requirement: Operation history limits

История SHALL быть ограничена 1000 операциями без вытеснения
dedup; новые операции блокируются также после накопления 16 MiB результатов (последний
результат может превысить порог). Дополнительный слот зарезервирован для отмены.
После лимита новые операции получают 429 до контролируемого restart.

#### Scenario: Operation history exhausted

- **WHEN** достигнут лимит операций/результатов
- **THEN** dedup-записи не вытесняются ради новой команды; отмена сохраняет резервный слот

### Requirement: No implicit mutation replay

Клиент SHALL NOT автоматически повторять mutation при потере ответа или восстановлении
соединения/входа. Сначала проверяется requestId чтением; тот же id можно повторить только
в том же runtime. История неперсистентна: после restart проверяется фактическое состояние,
а неизвестная операция не объявляется ни успешной, ни безопасной для автоматического повтора.

#### Scenario: Lost mutation response

- **WHEN** клиент не получил ответ на принятую mutation
- **THEN** он читает /api/requests/:id, не запускает действие автоматически второй раз

### Requirement: Bounded resumable SSE

GET /api/snapshot SHALL возвращать instance/sequence/logSequence/snapshot Result и
активные operations. Installation inspection выполняется до захвата состояния/курсора.
Авторизованный GET /api/events принимает instance и after; секретов в URL нет.
SSE id монотонен, типы событий — status/logs/progress/metrics/operation; heartbeat — 15 s.

#### Scenario: Establishing a stream

- **WHEN** клиент получает snapshot и открывает SSE
- **THEN** cursor согласован со snapshot, instance и watermark логов

### Requirement: Replay and resynchronization

Replay SHALL использовать Last-Event-ID, буфер максимум 256 кадров и 1 MiB. Клиент
применяет только новые id; слишком старый/будущий cursor вызывает resync и закрытие,
другой instance — 409 и новый snapshot. При первом replay отбрасываются logs id ≤
logSequence snapshot. Status/progress заменяются, metrics объединяются по time,
логи — по LogLine.id. Успешная operation инициирует обновление данных без повтора команды.

#### Scenario: Replay window no longer covers the cursor

- **WHEN** клиент возвращается с неподходящим cursor
- **THEN** backend требует resync, а клиент получает новый snapshot без replay mutation

### Requirement: Event stream resource and authorization limits

Backend SHALL допускать максимум 16 SSE-соединений. Сессия перепроверяется перед каждым
событием/heartbeat; logout прекращает доступ. Backpressure разрывает поток, не создаёт
неограниченную очередь. Завершение backend закрывает HTTP/SSE и запускает drain ядра.

#### Scenario: Logout with an open event stream

- **WHEN** сессия отозвана
- **THEN** открытый SSE не сохраняет доступ к дальнейшим событиям

### Requirement: Session-bound file transfers

POST /api/files/:kind/import SHALL принимать binary bytes и X-Request-ID, не путь клиента.
POST /api/files/:kind/export принимает JSON и создаёт операцию экспорта;
GET /api/downloads/:id использует одноразовый ограниченный download ticket.
POST требует Origin, session, CSRF, instance; работа с данными после staging выполняется
под executor/lock и stopped checks. Проверка формата/архивов принадлежит worlds-backups.

#### Scenario: Bounded import and export

- **WHEN** клиент импортирует файл или готовит download
- **THEN** действуют следующие лимиты

| Ограничение                       | Значение                                                       |
| --------------------------------- | -------------------------------------------------------------- |
| INI upload                        | 2 MiB                                                          |
| World ZIP upload                  | 256 MiB                                                        |
| Staged transfers/downloads        | До 8 одновременно                                              |
| Download TTL до начала скачивания | 5 минут                                                        |
| Экспорт                           | 2 GiB; проверяется после формирования, требуется место backend |
| Upload pipeline timeout           | 120 s; общий requestTimeout 15 s может прервать раньше         |

### Requirement: Download authorization and staging cleanup

Download SHALL быть привязан к создавшей сессии с проверкой во время передачи.
Приватный staging очищается при завершении/ошибке/обрыве/shutdown; после аварии удаляются
только узнаваемые помеченные артефакты, неизвестные файлы сохраняются. Медленные WAN
uploads и реальные proxy timeouts не считаются принятыми по результатам fixture-тестов.

#### Scenario: Another session requests a download

- **WHEN** ticket использует не создавшая его сессия либо истёк TTL
- **THEN** доступ отклоняется; нужно заново подготовить экспорт

### Requirement: LAN HTTP boundary

Панель SHALL использовать HTTP для локального доступа и доверенной LAN. UI и документация
SHALL предупреждать о незашифрованной передаче пароля и сессии при LAN-доступе.
Forwarded-заголовки SHALL NOT обходить Host/Origin. Настройка firewall/роутера — действие
оператора, не автоматическое действие приложения.

#### Scenario: Spoofed forwarded headers

- **WHEN** запрос имеет неверный Host/Origin, но подходящий X-Forwarded-* header
- **THEN** проверка происхождения не обходится

## References

- [Реестр](../../../src/shared/web-contracts.ts), [security](../../../src/backend/http/security.ts),
  [routes](../../../src/backend/http/command-routes.ts), [operations](../../../src/backend/http/operations.ts),
  [events](../../../src/backend/http/events.ts), [transfers](../../../src/backend/http/transfers.ts).
- [HTTP tests](../../../tests/http-api.test.ts), [events tests](../../../tests/http-events.test.ts),
  [operations tests](../../../tests/http-operations.test.ts), [transfers tests](../../../tests/http-transfers.test.ts),
  [client tests](../../../tests/web-client.test.ts).
- [Вход](../administrator-auth/spec.md), [данные архивов](../worlds-backups/spec.md),
  [UI](../browser-client/spec.md), [инструкции](../../../docs/BACKEND.md), [приёмка](../../../docs/TESTING.md).
