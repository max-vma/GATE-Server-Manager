# Контекст проекта

## 2026-12-28 — упрощение входа без стандартного пароля

По согласованному в диалоге варианту добавлены native first-admin setup и опциональный
«Запомнить вход на этом компьютере». Общий admin/admin и логин не добавлялись.
Параллельные пользовательские правки ROADMAP.md/WEB_MIGRATION_PLAN.md с отдельным этапом 8
(автокаталоги, admin/admin, смена логина/пароля) сохранены; этот отдельный этап не реализован.

Portable при первом открытии панели через трей предлагает создать/повторить пароль
в Windows Forms окне. Только приватный initialize/ready канал принимает setup-admin с
launcher token; HTTP без файлового токена не ослаблен. Первый пароль нельзя заменить
повторной командой. Настройка только loopback без allowRemote/publicOrigin; standalone
и remote используют прежний setup-token. При autostart форма не появляется до открытия панели.
Пароль не идёт в URL/argv/environment/лог/временный файл; stdin явно UTF-8.
Shutdown ждёт native credential write; потеря pipe не выдаёт отложенный ответ.

Remember выключен по умолчанию. gate_remember — random 256-bit HttpOnly/SameSite=Strict
cookie на 30 дней, Secure при HTTPS. Backend хранит только SHA-256 token hash в имени
immutable JSON-записи remembered-devices, expiry/origin/admin identity. Не SQL-БД.
Максимум 32 устройства; неизвестные/повреждённые файлы сохраняются и не дают доступ.
Cookie устройства восстанавливает только новую сессию через /api/auth/session, не даёт
прямого доступа к API/files/SSE; CSRF и instance обновляются, mutation не повторяется.
Logout отзывает device и все его активные сессии; другие устройства не отзываются.
Восстановление сессии отклоняется при конкурентном отзыве. Новый обычный вход снимает
remember данного браузера. Origin/credentials change и expiry делают запись недействительной.

Проверки: lint 0/0, typecheck/build; 214 unit/integration в 30 файлах, Browser E2E 6/6.
Проверены native protocol/Unicode password через built Node и C# smoke без UI,
remember после настоящего restart, logout/revocation, expiry, origin/admin binding,
повреждённая запись, лимит, junction, отсутствие plaintext и свежий CSRF/instance.
`pnpm dist:portable` собрал
dist/GATE-0.1.0-windows-x64-6dcf8afef5d04aeda800489ef1e5b3af.zip;
`pnpm test:portable -Archive <ZIP>` прошёл дважды без системного Node в PATH.
Smoke теперь создаёт случайного администратора только во временной фикстуре, повторный
запуск его не заменяет. Реальная ручная форма/клики и чистая Windows остаются приёмкой.
Format-долг — прежние 53 файла; главный UI chunk 700.90 kB, 4 deprecated prod deps.
`git diff --check` — код 0. Игра/depot/реальные saves и OS/network settings не трогались.
Коммит/релиз не публиковались. Инструкции README/HTTP_API/WEB_UI/PORTABLE_WINDOWS обновлены.

## 2026-12-28 — веб-миграция, этап 7 (код готов, ручная приёмка ожидается)

Electron удалён из исходников, зависимостей и сборки: host/bootstrap/window/security,
preload/IPC, electron-vite/electron-builder и их конфиги, Electron E2E и 10 тестов
удалённого IPC/native stop-dialog. `src/main` — независимое ядро, `src/renderer` — браузер;
исторические имена не менялись. Browser Api facade теперь прямой экспорт browserApi,
без window.api/proxy/isWeb. Маркер electron-safe-storage остаётся для безопасной миграции.
Legacy internal contracts/DesktopActions непубличны; Node отклоняет native dialogs/OS effects.

`pnpm build` собирает только backend/web, `pnpm dev --config <absolute JSON>` пересобирает
и запускает тот же Node backend (без hot reload). `pnpm test:web` использует основной
playwright.config.ts. `dist:win`, preview, test:electron и отдельный playwright.web.config удалены.
В portable включаются инструкции обновления/отката. README, архитектура, ограничения,
AGENTS.md/CODE_STYLE.md и ESLint описывают browser/API/backend вместо Electron.

Browser E2E — 5 сценариев: setup/секреты/две вкладки/INI upload/download/login;
навигация/reload; backup/restore с отменой/предварительной копией; внешняя INI правка;
offline/reconnect и настоящий restart built backend с новым входом/сохранением черновика.
Обнаруженный offline-индикатор исправлен: offline закрывает SSE, online перечитывает данные,
mutation не повторяется. Тесты переиспользуют сессию, backend rate limit не ослаблен.
Error-dialog ожидаемой ошибки snapshot после restart закрывается перед новым входом.

Проверки: lint 0/0, typecheck/build, 197 тестов в 28 файлах, Browser E2E 5/5.
Число unit/integration: 204 − 10 удалённых транспортных + 3 browser force-stop = 197.
`pnpm dist:portable` собрал
dist/GATE-0.1.0-windows-x64-9240ec0405f54bd1a163a560a1ac2f09.zip;
`pnpm test:portable -Archive <ZIP>` прошёл дважды без системного Node в PATH, в пути с
кириллицей/пробелами. Concurrent unit+packaging повторил прежний 20 s recovery timeout;
полный повтор отдельно прошёл 197/197, timeouts/assertions не менялись. Первый build
прерван tool timeout 120 s (артефакт a1b23a3e не принят); новый build с лимитом 600 s успешен.
Format-долг — 53 неизменённых файла, главный chunk 700.24 kB, 4 deprecated prod deps;
React/jsx-a11y plugins не объявляют peer ESLint 10, фактический lint проходит.

Отчёт: [docs/WEB_MIGRATION_STAGE_7.md](docs/WEB_MIGRATION_STAGE_7.md).
Обновление/откат: [docs/PORTABLE_UPGRADE.md](docs/PORTABLE_UPGRADE.md).
**Этап 7 не закрыт как Windows-релиз:** чистая Windows, клики трея/browser/logs, crash
при трее, фактический вход с autostart, другая учётная запись и ручной upgrade/rollback
остаются приёмкой. Этап 8 не начат. Игра, Steam depot и настоящие saves не использовались,
OS/network settings не менялись. Коммит и публикация релиза не выполнялись.

## 2026-12-28 — веб-миграция, этап 6

Реализация Windows portable/tray завершена. Отчёт:
[docs/WEB_MIGRATION_STAGE_6.md](docs/WEB_MIGRATION_STAGE_6.md), инструкция:
[docs/PORTABLE_WINDOWS.md](docs/PORTABLE_WINDOWS.md). Работа остановлена на границе этапа 6.
Полное удаление Electron уже предусмотрено этапом 7; он не начат.

`windows/*.cs` — native .NET Framework Windows Forms x64 WinExe. Сборка через штатный csc,
не требует установки SDK у пользователя. Launcher запускает bundled runtime/node.exe без
консоли, shell не участвует в запуске backend. Mutex/event с current-user ACL привязаны
к SID/сессии/portable-пути; повторный запуск сигнализирует открыть существующую панель.
Трей: панель, состояние backend, logs, явный HKCU Run autostart и подтверждённый выход.
Игра при старте launcher не запускается и при выходе не сохраняется/не завершается.
При drain трей ждёт, без force-kill; после crash автоматического restart нет.

Backend `--launcher --config <absolute JSON>` включает только приватный stdin/stdout
JSON-протокол: initialize с 256-bit random token, ready с origin/instance/dataDirectory,
shutdown с тем же token. Секрет не передаётся в argv/environment/URL/логах. EOF/ошибка pipe
запрашивает drain; вывод диагностики после потери pipe не должен аварийно прерывать cleanup.
Public /health теперь содержит instance; native сверяет его с приватным ready, допускает
только loopback HTTP и отключает proxy/redirects. Сам health не аутентифицирует управление.
Remote HTTPS backend остаётся доступен через standalone Node, без tray.

`pnpm dist:portable` собирает legacy Electron для регрессии, но в ZIP попадают только
native EXE, Node x64 с машины сборки, backend/web/resources и hoisted prod node_modules.
Упаковка offline deps через pnpm deploy --legacy --node-linker hoisted; LICENSE Node
получает из официального GitHub по точному тегу. build.json фиксирует Node version/SHA256.
Архив содержит реальные файлы без junctions, .NET ZipFile не пропускает скрытые файлы.
Существующий backend.json не перезаписывается; default создаётся с отдельным data рядом.
Autostart только в native tray, не через браузер; запись другой установки не заменяется.

Итоговые проверки: lint 0/0, typecheck/build, 204 теста в 29 файлах; Browser E2E 1/1,
Electron E2E 2/2. `pnpm dist:portable` собрал
dist/GATE-0.1.0-windows-x64-ebe53d8db03642798e61ca1a52abd3e9.zip.
`pnpm test:portable -Archive <ZIP>` дважды запустил его из отдельной временной папки
с кириллицей/пробелами без системного Node в PATH и проверил штатное завершение.
Один concurrent прогон во время упаковки превысил 20 s старого recovery-теста; полный
повтор без упаковки прошёл 204/204. Assertions/timeouts не ослаблялись.
Format-долг — прежние 58 файлов, UI chunks около 700 kB. Deprecated prod deps pnpm — 4.

Чистая Windows, ручной UI трея/default browser/logs, crash при работающем трее и реальный
вход пользователя с autostart не проверены: остаются ручной приёмкой этапа 7.
Автотесты не включали autostart, не меняли OS/network settings, не запускали реальную игру,
SteamCMD/depot и не трогали настоящие saves. Публикации релиза/коммита не выполнялось.

## 2026-12-28 — веб-миграция, этап 5

Этап 5 завершён. Отчёт: [docs/WEB_MIGRATION_STAGE_5.md](docs/WEB_MIGRATION_STAGE_5.md).
Инструкция: [docs/WEB_UI.md](docs/WEB_UI.md). Работа остановлена; этап 6 не начат.

`pnpm build` собирает также out/web обычным Vite. Node раздаёт этот каталог через Fastify
с того же origin, что API; основной адрес http://127.0.0.1:3210/, страницы используют hash routes.
Если out/web отсутствует, backend API-only. pnpm dev пока запускает Electron.
window.api остаётся только в client/index.ts как адаптер совместимости, не устанавливается
в браузере. UI использует импортируемый typed Api facade и отдельный HttpClient.
Electron/preload ещё не удалены: portable/tray — этап 6, удаление/приёмка — этап 7.

WebGate показывает setup/login, CSRF/instance хранятся в памяти. При logout/expiry App не
размонтируется: несохранённые поля остаются после входа. Есть индикатор соединения и reconnect.
Нет автоматического повтора mutation: потерянный ответ сверяется GET по requestId.
EventSource использует event cursor/log watermark; логи/метрики дедуплицируются. Resync
перечитывает snapshot, сетевой разрыв использует штатное переподключение EventSource.
Старый snapshot не перезаписывает более новый load; dirty-редакторы не обновляются принудительно.

Форма не получает пароль/flags как лишние поля схемы: пустой пароль — keep, непустой — replace,
отдельный clear требует веб-подтверждения. web.configuration.apply сохраняет поля/секрет атомарно
и проверяет ревизию. web.settings.save аналогично защищает preferences; общий savePreferences
сохраняет порядок capability validation → commit → OS effects (headless ничего не включает).
Sandbox save привязан к миру, а не только revision. Старые desktop API совместимы.
Windows tray/autostart-настройки скрыты по capabilities. React/Radix confirm заменил window.confirm.

Пути задаёт только локальный backend.json. installDirectory принимает существующую пустую папку
или установку с ожидаемым EXE для повторного запуска; неизвестная непустая папка отклоняется.
serverDirectory и installDirectory взаимоисключающие. Мастер объясняет backend-пути,
не принимает произвольный путь клиента. Автоматический download/start игры не добавлен.

Файловые POST /api/files/:kind/import/export используют сессию, Origin/CSRF/instance,
общий executor/fileTask/OperationLock и серверную проверку остановки. Binary INI ≤ 2 MiB,
ZIP ≤ 256 MiB, до 8 staged transfers/downloads; экспорт ≤ 2 GiB после формирования.
Downloads одноразовые, только для создавшей сессии, TTL 5 минут; поток проверяет сессию.
Ошибки/обрыв/shutdown очищают временные файлы. После аварии cleanStaging удаляет только
помеченные каталоги с известными UUID-артефактами; неизвестные файлы сохраняются.
Общий HTTP requestTimeout 15 s может прервать медленный upload раньше pipeline limit 120 s.

Финальные проверки: lint — 0 ошибок/предупреждений, typecheck/build прошли;
189 тестов в 27 файлах, Browser Chromium E2E 1/1, Electron E2E 2/2 прошли.
E2E outputDir разделены, чтобы параллельные проверки не удаляли чужие артефакты.
20 новых unit/integration тестов в четырёх файлах. Chromium установлен в Playwright cache.
format:check сохраняет 58 исходных долгов; изменённые файлы отформатированы.
Главные UI chunks выросли примерно до 700 kB; предупреждение не скрыто.
git diff --check — 0. Реальная игра/depot/настоящие saves и OS/network settings не трогались.
E2E использует built backend, текущий Windows DPAPI и фиктивный EXE, который не запускается.
Чистая Windows, другой пользователь, WAN/large-file proxy и полный portable остаются впереди.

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
