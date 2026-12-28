# Backend: запуск и диагностика

Это справочник разработчика и локального оператора Windows backend. Приложение не является
опубликованным релизом. Пользовательский браузерный сценарий — в [WEB_UI](WEB_UI.md),
portable/tray — в [Windows guide](PORTABLE_WINDOWS.md), матрица фактических проверок —
в [TESTING](TESTING.md). Здесь приведены примеры эксплуатации, не полный нормативный API.

## Запуск из исходников

Нужны Windows x64, Node.js 24+ и pnpm. Основные команды проекта:

```powershell
pnpm build
pnpm backend
```

Для отдельной сборки: `pnpm build:backend` и затем `pnpm backend`. Эквивалентный прямой
запуск — `node out/backend/index.js`. UI собирается отдельно командой `pnpm build:web`;
`pnpm dev` собирает backend/UI и запускает Node. Это не отдельный Vite dev server.

База путей вычисляется от entry point, не от текущего working directory: в исходниках это
корень репозитория, в portable — каталог рядом с GATE.exe. Backend читает `backend.json`
рядом с entry point, если файл существует; иначе использует каталог `data` там же.
Конфигурация передаётся только локальным оператором:

```powershell
pnpm backend --config "D:\GATE\backend.json"
```

Пример минимального JSON:

```json
{
  "dataDirectory": "D:/GATE-data"
}
```

Пути в конфигурации должны быть абсолютными; обратные слеши JSON экранируются. Неизвестные
поля и чрезмерно большой или повреждённый JSON отклоняются без печати содержимого в лог.
Конфигурация не принимает shell-команды или произвольные исполняемые файлы.

Для новой установки backend готовит отдельные `server`, `backups` и, при явном действии
установки, `steamcmd` рядом с приложением. Старые/явные пути сохраняются без автоматического
перемещения. Допускаются только конкретные управляемые подпапки; системные каталоги,
ссылки, пересечения установки/backup и неизвестные файлы не становятся допустимыми из-за
указания `dataDirectory`.

Не направляйте новый backend на исходный Electron userData для записи. Используйте
`migrateFrom` в отдельный новый каталог и сначала сохраните независимую копию исходных
данных. Источник миграции не меняется, но миры, архивы, process state, логи и Steam depot
автоматически не копируются. Миграция настроек сбрасывает старый секрет и требует повторно
ввести известный игровой пароль; она не является backup мира и не должна выполняться
параллельно со старым менеджером. Подробности пошагового переноса и отката — в
[portable upgrade guide](PORTABLE_UPGRADE.md).

## Краткая карта слоёв

```text
src/shared/           типы и схемы контрактов
src/main/             ядро, команды, игра, настройки, backup, мониторинг
src/adapters/windows/ Windows-интеграции, включая DPAPI
src/backend/          HTTP host, auth, staging, launcher channel и shutdown
src/renderer/         браузерный React UI и typed client
windows/              native C# launcher и tray
```

Зависимости направлены к ядру: shared не зависит от host/UI; backend связывает ядро и
Windows adapters; браузер работает через явный typed HTTP API. Старые имена каталогов
`src/main` и `src/renderer` не означают Electron. Shell, произвольные команды и произвольные
пути от renderer не принимаются. Детали владения поведением описаны в проверках кода и
тестах; этот раздел не задаёт вторую архитектурную спецификацию.

## HTTP и reverse proxy: справочные примеры

Backend по умолчанию слушает `127.0.0.1:3210`; если порт занят, он не присоединяется к
чужому сервису. Быстро проверить только готовность backend можно так:

```powershell
Invoke-RestMethod -Uri 'http://127.0.0.1:3210/health' -Method Get
```

Health описывает backend instance, а не Query-ready состояние игры. Для authenticated
операций браузер получает session, CSRF token и runtime instance через штатный вход и
snapshot. Не помещайте credentials или токены в URL/командную строку и не повторяйте
изменяющий POST при неизвестном результате; сначала выясните состояние через UI/API.
Маршруты и точные ограничения принадлежат основному контракту `openspec/specs/http-api`;
путь намеренно приведён текстом, поскольку OpenSpec не входит в portable ZIP.

Удалённый HTTPS доступ — отдельная настройка оператора. Пример локального backend за proxy:

```json
{
  "dataDirectory": "D:/GATE-data",
  "http": {
    "host": "127.0.0.1",
    "port": 3210,
    "allowRemote": true,
    "publicOrigin": "https://gate.example"
  }
}
```

Настройте TLS на reverse proxy, сохраните точные Host/Origin публичного origin и выключите
buffering для SSE. Не публикуйте TCP-порт Node напрямую, не отключайте TLS validation и не
пишите cookies, пароли, тела запросов или токены в proxy access logs. Параметр `allowRemote`
не включает TLS в Node. Firewall/router и proxy приложение автоматически не настраивает.
Удалённый proxy/WAN требует отдельной приёмки; успешный локальный запрос её не заменяет.

## Диагностика Windows secret

Windows provider использует DPAPI `CurrentUser`. Смена Windows-пользователя, профиля или
машины может сделать старый ciphertext недоступным. Провайдер и исправность helper — не
доказательство, что конкретный старый секрет расшифруется; для `SECRET_LOCKED` сначала
проверьте, запущен ли backend нужной учётной записью и доступны ли поставляемые resources.
Если известен игровой пароль, введите его через интерфейс. Не редактируйте ciphertext,
не копируйте его в журнал и не удаляйте защитные поля как способ «починки».

Backend использует фиксированный PowerShell helper, `shell:false` и stdin/stdout; plaintext
не должен попадать в argv, environment, файл или логи. Если helper/resource недоступен,
сохраните нейтральный код ошибки и журнал менеджера без секретов. Не заменяйте locked secret
пустым паролем. Источники Microsoft и границы испытаний находятся в
[RESEARCH](RESEARCH.md); end-user шаги переноса — в [PORTABLE_UPGRADE](PORTABLE_UPGRADE.md).

## Проверки и ограничения

Команды разработки: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` и `pnpm test:web`.
Portable сборка/fixture smoke: `pnpm dist:portable` и `pnpm test:portable -Archive <ZIP>`.
Результаты, версии, ограничения mocks и ручная приёмка фиксируются в [TESTING](TESTING.md),
а не выводятся из успешного старта процесса. Реальная игра, depot, saves, чистая Windows,
tray/autostart и удалённый HTTPS не считаются принятыми без соответствующей проверки.
