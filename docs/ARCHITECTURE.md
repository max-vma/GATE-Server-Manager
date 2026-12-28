# Архитектура GATE Server Manager

Фактическая Windows-архитектура после удаления Electron на этапе 7.
Системными операциями владеет Node backend; браузер не владеет жизненным циклом игры.

## Слои

```text
src/shared/           # TS/Zod, контракты, типы, без Node и UI
src/main/             # Историческое имя каталога независимого ядра
  application.ts      # Композиция зависимостей
  commands/           # Общий исполнитель, политика блокировки и сценарии
  abiotic/            # Пути, аргументы, INI и Query Abiotic Factor
  server/             # Идентичность процесса, recovery, readiness и restart
  settings/           # Версии, ревизии, atomic commit и миграция
  infra/              # Файлы, INI, безопасные архивы
  backups/, worlds/, configuration/, monitoring/, logging/, network/
src/adapters/windows/ # DPAPI и интеграции Node host
src/backend/          # Entry point, HTTP, SSE, auth, файловый staging, shutdown
src/renderer/         # Историческое имя каталога браузерного React UI
  src/client/         # Типизированный HTTP facade, SSE, login и веб-диалоги
windows/              # Native C#/.NET Framework launcher и Windows Forms tray
```

`main` и `renderer` не означают процессы Electron. Electron, preload, desktop IPC,
electron-vite и electron-builder удалены. Переименование доменных каталогов не требуется.

## Направление зависимостей

- Shared не импортирует Node, React, backend, main или renderer.
- Ядро main не импортирует backend, renderer или Electron. Зависимости host передаются явно.
- Backend импортирует ядро, shared и платформенные адаптеры, но не UI.
- Адаптеры не импортируют backend/UI. Ядро и адаптеры не зависят от React.
- Браузер импортирует только UI/shared и обращается к явному HTTP allowlist через client.
- ESLint контролирует эти границы. `window.api`, произвольных shell-команд и путей из UI нет.

Legacy internal contracts и `DesktopActions` остаются внутри ядра для совместимости
сценариев и тестов. Node host отклоняет нативные диалоги/OS effects; HTTP их не публикует.
Это не второй транспорт и не исполняемый desktop-host.

Backend определяет базу по entry point: папка GATE.exe или корень исходников, не cwd.
Новые настройки получают `server`/`backups`, SteamCMD готовится в `steamcmd` только при
установке. Явные и сохранённые пути, legacy backup fallback и имеющийся data/steamcmd
сохраняются. Только точные управляемые подпапки исключаются из защиты базы менеджера;
защита системных/data/migration путей остаётся. Метка установки разрешает частичный retry,
неизвестные файлы без неё не перезаписываются. SteamCMD распаковывается в уникальный staging
и публикуется без перезаписи существующих файлов.

## Команды и состояние

`Application.commands` валидирует Zod-вход, проверяет shutdown, использует общий
`OperationLock` и `ensureStopped`, нормализует ошибки и маскирует секреты. HTTP,
автоперезапуск и плановые backup используют один исполнитель. Чтения и отмена
SteamCMD доступны во время изменяющей операции; составные сценарии не берут lock повторно.

Только server владеет состоянием игрового процесса. Создание процесса не доказывает
готовность: её подтверждает Steam Query. Recovery повторно проверяет PID, EXE и время
создания, не наследует прежнюю readiness и не присваивает неизвестный внешний процесс.
Установка имеет отдельный InstallProgress, а не статус процесса installing/updating.
Force-stop проверяет идентичность и не объявляется безопасным save-and-exit.

## HTTP и браузер

Fastify раздаёт `out/web` и API с одного origin. Hash routes не требуют серверного роутинга.
По умолчанию только `127.0.0.1:3210`; удалённый доступ требует явной настройки и HTTPS proxy.
Проверяются Host/Origin/Fetch Metadata, session, CSRF и instance. CSP включён, CORS нет.
Первичная настройка Node использует локальный admin-setup-token; portable также принимает
первый пароль из native-окна только по приватному launcher-каналу. Сервер хранит scrypt hash,
cookie — HttpOnly/SameSite=Strict (Secure при HTTPS). Секрет игры не выдаётся через HTTP.
Опциональный remembered-device token сохраняет вход на 30 дней после restart. На диске
только хеш и metadata в remembered-devices; logout отзывает устройство и связанные сессии.
Это не SQL-БД и не сохранение plaintext-пароля. API всё равно требует новую сессию/CSRF/instance.

Mutation имеет requestId/operationId. При потере ответа клиент сверяет результат GET,
не повторяет POST автоматически. Журнал операций ограничен памятью текущего runtime;
после рестарта нужна новая сессия (по паролю или remembered cookie) и проверка фактического состояния.

SSE использует ограниченный replay, монотонный cursor, heartbeat, log watermark,
дедупликацию и resync. Сессия проверяется также в потоке. React/Zustand сохраняют
грязные формы при reconnect и повторном входе, но не при закрытии браузера.
Веб-подтверждение передаёт явный confirmed; backend заново проверяет состояние.

Файловые uploads содержат байты, не пути клиента. Приватный staging, лимиты,
общий lock, проверка остановки и безопасный ZIP extractor защищают импорт.
Downloads одноразовые, ограничены TTL и сессией; временные данные очищаются при завершении,
ошибке и штатном shutdown. После аварии удаляются только узнаваемые помеченные артефакты.
Подробности и лимиты: [HTTP_API.md](HTTP_API.md), [WEB_UI.md](WEB_UI.md).

## Данные и секреты

Settings v2 разделяет backend/ui; запись атомарна, проверяет ревизию и сохраняет backup.
Повреждённый оригинал сохраняется, будущая версия не перезаписывается. INI сохраняет
неизвестные строки и отклоняет внешние изменения. Backup/restore использует staging,
проверки CRC/путей/ссылок и предварительную копию текущего Saved.

Секреты — provider-tagged envelope; Windows DPAPI CurrentUser вызывается helper-процессом
по stdin/stdout без секрета в argv/environment/файле. Неизвестный провайдер блокирует запуск,
а не превращает пароль в пустой. Старый safeStorage распознаётся только для миграции;
миграция копирует настройки в новый каталог, сбрасывает секрет/автоматизацию и требует
повторного ввода. [BACKEND.md](BACKEND.md), [WINDOWS_SECRETS.md](WINDOWS_SECRETS.md).

## Launcher, сборка и завершение

Native launcher запускает bundled Node без консоли и shell. Приватный stdin/stdout
протокол и случайный token подтверждают ready/shutdown; health instance сверяется
с приватным ready. Повторный запуск сигнализирует существующему launcher.
Трей открывает браузер/логи; HKCU autostart включается только явным действием пользователя.

Vite собирает отдельно backend и web. Portable ZIP включает native EXE, Node x64,
его лицензию, backend/resources/web и production node_modules. Пользователю не нужен SDK.

Shutdown прекращает приём команд, отменяет принадлежащий SteamCMD, ждёт lock/мониторинг,
останавливает планировщики/UPnP renewal, сохраняет журнал и освобождает data-directory guard.
Выход backend не сохраняет и не останавливает игру. Закрытие браузера не останавливает backend.

## Проверки и ограничения

Vitest: `tests/**/*.test.{ts,tsx}`. Playwright Chromium: `tests/browser/*.spec.ts`, built
backend/web. Native/portable smoke использует временные каталоги и синтетические процессы.
Реальная игра, Steam depot, настоящие saves и настройки ОС/сети в автотестах не используются.

Чистая Windows, ручной tray/autostart, реальный HTTPS proxy и игровой процесс требуют
отдельной приёмки. Linux/Wine/Docker — следующий отдельный этап, не реализован.
Матрица проверок и ручная приёмка: [TESTING.md](TESTING.md).
