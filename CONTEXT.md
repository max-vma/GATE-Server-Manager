# Контекст проекта

## 2026-12-28 — веб-миграция, этап 4

Этап 4 завершён. Отчёт: [docs/WEB_MIGRATION_STAGE_4.md](docs/WEB_MIGRATION_STAGE_4.md).
API/настройка: [docs/HTTP_API.md](docs/HTTP_API.md). Следующий этап — React в браузере.
Работа остановлена на границе этапа 4; этап 5 не начат.

Node backend по умолчанию слушает 127.0.0.1:3210. Fastify logger отключён; HTTP использует
строгий allowlist из shared/web-contracts и общий CommandExecutor/OperationLock.
Desktop IPC остаётся совместимым и не получает web-команды автоматически.
Первичная настройка требует admin-setup-token из локального dataDirectory; токен не печатается.
admin.json хранит scrypt hash/salt. Сессии серверные, 8 часов, HttpOnly/SameSite=Strict,
Secure при HTTPS publicOrigin. Host/Origin/Fetch Metadata и CSRF проверяются, CORS нет.
Лимиты: 5 auth-попыток/минуту, 32 сессии, JSON 64 KiB, 16 SSE-подключений.
Удалённое прослушивание требует allowRemote и HTTPS publicOrigin; TLS обеспечивает proxy.

HTTP snapshot/config не выдают password/ciphertext. Сохранение обычных полей не меняет
envelope даже при SECRET_LOCKED. web.password.change различает keep/replace/clear;
clear требует confirmed:true и может явно снять требование неизвестного секрета.
Новые destructive web-команды требуют подтверждение и повторно проверяют состояние в ядре.
Force-stop не объявляется безопасным сохранением. Подробности ошибок остаются в локальном логе.

Каждая mutation получает requestId/operationId, статус, result, у SteamCMD — progress/отмену.
История в памяти: 1000 записей, порог результатов 16 MiB, один резервный слот отмены;
dedup-записи не вытесняются. Вход хранится как SHA-256 fingerprint без plaintext-пароля.
Все command POST требуют X-GATE-Instance; после рестарта старый запрос отклоняется.
GET /api/requests/:id позволяет проверить потерянный ответ без повтора операции.
Это не персистентный журнал: после рестарта нужно сверять фактическое состояние.

SSE: 256 кадров/1 MiB, монотонные id, heartbeat 15 s, Last-Event-ID, resync при потере окна.
Snapshot захватывается с курсором синхронно после installation inspection; logSequence
позволяет отбросить уже включённые, но позже опубликованные batch-строки logger.
Сессия проверяется перед событием/heartbeat; slow consumer отключается без бесконечной очереди.
HTTP close и runtime drain идут параллельно, чтобы shutdown отменял принадлежащий SteamCMD.

Проверки: 169 тестов в 23 файлах, включая 20 новых HTTP/SSE/operation-тестов и настоящий
loopback SSE; lint — 0 ошибок/предупреждений, typecheck/build, Electron E2E — 2/2.
format:check по-прежнему сообщает о 74 исходных файлах; изменённый код отформатирован.
Сохраняется предупреждение renderer-чанка 585.99 kB. git diff --check — код 0.
Настоящая игра/depot/пользовательские saves и настройки ОС/сети не использовались/не менялись.
HTTPS reverse proxy проверен только на уровне конфигурации/cookie, не как реальный TLS-деплой.
Upload/download endpoints отсутствуют до этапа 5; native dialogs/произвольные пути не открыты.

## 2026-12-27 — веб-миграция, этап 3

Этап 3 завершён. Отчёт: [docs/WEB_MIGRATION_STAGE_3.md](docs/WEB_MIGRATION_STAGE_3.md).
Незакоммиченные изменения этапа 2 сохранены; продолжение выполнено поверх них.

SettingsService использует формат v2: backend/UI-предпочтения разделены, старый desktop API
получает объединённый preferences getter. SecretStorage имеет явный id; envelope хранит
provider/ciphertext, а passwordRequired не даёт неизвестному паролю стать пустым.
Repository проверяет ревизию, сохраняет валидный backup и повреждённый оригинал,
не перезаписывает будущую версию и блокирует запись без валидного восстановления.
Восстановление backup без известного секрета требует повторного ввода пароля.

Node использует WindowsSecretStorage: штатный .NET DPAPI CurrentUser через ограниченный
PowerShell helper. Секреты идут только по stdin/stdout дочернего процесса, не через argv,
environment, журнал или plaintext-файл. Новый backend не пробует safeStorage ciphertext
как DPAPI. Desktop временно сохраняет явно помеченный Electron-provider.
Оба helper-скрипта копируются сборкой в out/backend/resources, оттуда запускается Node host.

Локальный backend.json принимает migrateFrom/serverDirectory/backupDirectory.
Миграция публикует проверенную независимую копию settings.json без замены чужого файла,
проверяет источник до/после публикации и при сбое удаляет только свою неизменённую копию.
Секрет и признаки автоматического запуска сбрасываются; process.json/миры/архивы не копируются.
Legacy v0/v1 не обновляются Node host на месте, включая legacy recovery backup.
Исходный backup-каталог не подключается автоматически для записи.

Запуск проверяет секрет до updateBeforeStart; подключение существующей установки без
известного секрета требует ввода. Проверка desktop capabilities выполняется до сохранения,
OS-side effects — после, чтобы EXTERNAL_CHANGE не менял OS-настройки.

Проверки: 149 тестов в 20 файлах, lint — 0 ошибок/предупреждений, typecheck/build,
Electron E2E 2/2. DPAPI проверен под текущей учётной записью на фикстурах, включая копию
ресурса в пути с кириллицей/пробелами. Реальная игра, depot, настоящие сохранения и настройки
ОС/роутера не использовались/не менялись. Остались 74 файла исходного format-долга и
предупреждение renderer-чанка 585.99 kB.

HTTP/SSE, админ-сессии и браузерная форма ввода пароля — последующие этапы.
Публичного управления Node backend ещё нет; typed core configuration.save уже работает
с DPAPI. Portable/чистая Windows/другая учётная запись не проверялись.
Работа остановлена; этап 4 не начат.

## 2026-12-27 — веб-миграция, этап 2

Этап 2 завершён. Отчёт: [docs/WEB_MIGRATION_STAGE_2.md](docs/WEB_MIGRATION_STAGE_2.md).
Инструкция: [docs/BACKEND.md](docs/BACKEND.md).

Application больше не импортирует Electron и не создаёт WindowsProcessDriver/логгер.
ApplicationDependencies передаёт каталоги, версию, драйвер, SecretStorage, LogService,
получателя событий и desktop-порты. Нативные операции остались в ipc/bootstrap host.
Общий startApplication используется Electron и Node; эксклюзивный Windows named pipe
не даёт двум runtime владеть одним каноническим каталогом данных. Он не принимает команды
и освобождается ОС после аварии, без удаления stale lock-файлов.

`pnpm build` теперь собирает также `out/backend/index.js` обычным Vite SSR для Node 24.
Entry point принимает только `--config <absolute JSON path>` с dataDirectory, не поднимает
HTTP и не выполняет server.start при старте. Управление через браузер — будущие этапы.
Node SecretStorage пока fail-closed: шифрование недоступно, старый секрет блокирует запуск,
а не превращается в пустой пароль. DPAPI и миграция — этап 3, он не начат.

electron-log удалён из зависимостей и тестовых mock. Независимый JSONL-журнал:
dataDirectory/logs/main.log, ротация 1 MiB + 3 файла, фильтр уровня, ограниченная очередь,
маскирование до усечения, отбрасывание неполных oversized-строк и drain при завершении.
Shutdown закрывает команды, отменяет только принадлежащий SteamCMD, ждёт lock/мониторинг,
останавливает автоперезапуск/UPnP renewal, сохраняет журнал и освобождает guard.
Новые запуски запрещены и после асинхронных проверок. Игра не завершается при выходе backend.

115 тестов в 17 файлах прошли; lint — 0 ошибок/предупреждений; typecheck и build прошли;
Electron E2E — 2/2. Проверен built Node entry, в том числе recovery живой копии Node.exe
через настоящий PowerShell-драйвер после перезапуска менеджера. Это не реальная игра.
Steam depot и настоящие сохранения не использовались, настройки ОС/роутера не менялись.
Остались исходный долг форматирования в 76 файлах и renderer-чанк 585.99 kB;
детали — в отчёте. Изменённые файлы проходят Prettier, git diff --check — код 0.

Следующий этап — хранилище/миграция данных и Windows SecretStorage.
По указанию пользователя работа остановлена на границе этапа 2.

## 2026-12-27 — веб-миграция, этап 1

Этап 1 завершён. Отчёт: [docs/WEB_MIGRATION_STAGE_1.md](docs/WEB_MIGRATION_STAGE_1.md).
Удалены `src/main/services/*`, старый `games/abiotic-factor/adapter.ts`
и неиспользуемые `app/use-cases/*`; runtime и тесты используют доменные модули.

`Application.commands` — общий CommandExecutor: Zod, единый OperationLock,
ensureStopped и нормализация/маскирование ошибок. IPC сохраняет проверку sender/frame/URL;
трей, автозапуск, автоперезапуск и плановые копии используют этот же исполнитель.
Внутренние `server.autorestart` и `backups.scheduled` не выставлены в IPC/preload.
Составные start → update → backup не захватывают блокировку повторно.
Отмена SteamCMD и чтение доступны во время изменяющей операции.

Установка больше не меняет статус процесса на installing/updating; отдельно работает
InstallProgress. После установки/сбоя/отмены сбрасывается кэш инспектора и повторно
проверяется процесс. Исправлен путь журналов Saved/Logs/Logs → Saved/Logs.
Recovery сбрасывает старую readiness; готовность по-прежнему подтверждается только Query.

Проверки: lint — 0 ошибок/предупреждений, 98 тестов в 14 файлах, build/typecheck
и Electron E2E 2/2 прошли. Остался исходный долг format:check в 82 файлах и предупреждение
о renderer-чанке 585.99 kB; подробности — в отчёте.

Следующий этап — backend без Electron на Windows. Он НЕ начат: Application всё ещё
использует Electron и WindowsProcessDriver, LogService — electron-log.
HTTP/SSE и браузерного UI ещё нет. Реальная игра, Steam depot, пользовательские сохранения
и настройки Windows/роутера в этом этапе не использовались и не изменялись.
По указанию пользователя работа остановлена; продолжение — только отдельным запросом.

## 2026-12-27 — веб-миграция, этап 0

План: [docs/WEB_MIGRATION_PLAN.md](docs/WEB_MIGRATION_PLAN.md).
Исходные результаты, карта модулей, сценарии и пробелы покрытия:
[docs/WEB_MIGRATION_BASELINE.md](docs/WEB_MIGRATION_BASELINE.md).

Выделены переиспользуемые временные фикстуры в `tests/fixtures/`;
существующие storage/process/core тесты используют их.
Application работает на доменных модулях, большинство unit-тестов — на старых services.
Следующий этап: одна реализация ядра. По указанию пользователя после каждого этапа
работа останавливается; этап 1 автоматически не начинается.

Итоговая проверка: lint — 0 ошибок/предупреждений, 57 тестов прошли,
build вместе с typecheck прошёл. Electron E2E — 2/2 на исходной production-сборке.
Остался исходный долг форматирования в 115 файлах и предупреждение сборки
о renderer-чанке 585.99 kB. Реальная игра не запускалась.
