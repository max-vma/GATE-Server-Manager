# Веб-миграция — этап 4

Дата: 2026-12-28. Этап завершён; этап 5 не начат.

## Реализовано

- Fastify HTTP host подключён к Node entry point, по умолчанию `127.0.0.1:3210`.
  Проверка здоровья backend отделена от Query-готовности игры. При ошибке listen
  выполняется cleanup runtime; закрытие браузера не управляет жизненным циклом игры.
- `shared/web-contracts.ts`: входные Zod-схемы, типы выходов, read/mutation/cancellation policy.
  Это отдельный от IPC allowlist без desktop-диалогов, произвольных команд/путей и internal actions.
  Все изменяющие сценарии вызывают тот же CommandExecutor и OperationLock.
- Отдельная публичная конфигурация/snapshot без пароля. Обычный save сохраняет secret envelope,
  включая locked-секрет. `web.password.change`: keep/replace/явный clear с подтверждением.
  SettingsService сохраняет DPAPI-путь и прежний fail-closed desktop saveConfig.
- Подтверждения destructive web-команд — явные валидируемые поля. Проверки остановки,
  идентичности процесса и backup перед изменением мира/restore остаются в ядре.
  Force-stop не переименован в безопасную остановку/сохранение.
- Административный setup по локальному токену, scrypt credential hash, серверные сессии,
  HttpOnly/SameSite cookies, Secure для HTTPS origin, Host/Origin/Fetch Metadata и CSRF.
  Ограничены auth-попытки, сессии, размер JSON и открытые SSE-потоки. Request logging отключён.
- Backend-owned операции: ID, статус, результат, progress SteamCMD и отмена по ID.
  Потерянный ответ проверяется GET по requestId, без повторной mutation. Dedup в runtime,
  ограниченная история без вытеснения ID, fingerprint вместо хранения секретного входа.
  X-GATE-Instance предотвращает незаметный replay после рестарта; история не персистентна.
- SSE: ограниченное окно replay, heartbeat, Last-Event-ID, resync, контроль backpressure
  и проверка сессии перед отправкой. Синхронная snapshot-проекция с курсором, watermark
  логов для batch-публикаций. В snapshot также есть активные операции.
- HTTP закрывается параллельно drain ядра, чтобы ждать операции и отменять собственный
  SteamCMD, не зависая на ожидании установки до вызова shutdown ядра.

Полный протокол, требования к клиенту и инструкции: [HTTP_API.md](HTTP_API.md).

## Реальные результаты проверок

| Проверка                   | Результат                                             |
| -------------------------- | ----------------------------------------------------- |
| `pnpm lint`                | 0 ошибок, 0 предупреждений                            |
| `pnpm typecheck`           | успешно                                               |
| `pnpm test`                | 169 тестов в 23 файлах, успешно                       |
| `pnpm build`               | Electron main/preload/renderer и Node backend успешно |
| `pnpm test:electron`       | 2/2 успешно на production-сборке                      |
| `pnpm format:check`        | код 1: прежний долг в 74 файлах                       |
| Prettier изменённых файлов | успешно                                               |
| `git diff --check`         | код 0                                                 |

Добавлены 20 тестов HTTP/SSE/операций в трёх файлах. Проверены Host/Origin/CSRF,
авторизация snapshot/read/operation/SSE, setup/login/logout/restart, rate limiting,
cookie-флаги, отсутствие пароля в snapshot/результате/логе, locked-envelope и явная очистка,
валидация до исполнения, лимит JSON, недоступность desktop/internal actions, dedup/conflict,
проверка потерянного ответа, stale instance, общая блокировка и отмена установки по ID.
Destructive request проверяет stopped state до обращения к миру.

Настоящий loopback SSE проверен через Node HTTP socket. Отдельно проверены replay,
переполнение по числу/байтам, future cursor, heartbeat/expiry/logout, slow consumer,
лимит подключений и очистка таймеров. Проверены терминальные результаты и лимит истории.
Существующие built-entry тесты продолжают использовать WindowsProcessDriver на синтетических
Node-процессах; это не реальная игра.

## Границы и остатки

- React в браузере, файловые upload/download и SPA-раздача — этап 5. На этом этапе файловых
  HTTP endpoints нет; передать системный путь или открыть native dialog через API нельзя.
- Старый Electron API пока содержит password-bearing config для неизменённого desktop UI;
  он не выставлен через HTTP. Electron E2E проверяет совместимость, не браузерный клиент.
- HTTPS reverse proxy не разворачивался: проверены конфигурация, строгий origin и Secure cookie,
  но не реальный TLS/удалённый доступ. Node не завершает TLS, прямой публичный TCP-порт запрещён.
- Windows ACL каталога должен ограничивать доступ к setup-токену/credentials; mode 0600
  не выдаётся за настройку Windows ACL. Настройки ОС/брандмауэра/роутера не менялись.
- Операционная история живёт до рестарта. После него клиент переподключается/входит,
  перечитывает состояние и не повторяет mutation автоматически. Это не exactly-once
  транзакция через аварию машины; клиентский reconnect/reducer ещё предстоит реализовать.
- Portable/чистая Windows, настоящая игра, Steam depot и пользовательские сохранения
  не использовались. Релизы не публиковались, агенты не делегировались.
- Сохранились 74 исходных format-долга и предупреждение renderer-чанка 585.99 kB.

Работа остановлена на границе этапа 4.
