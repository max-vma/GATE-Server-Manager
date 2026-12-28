# Дорожная карта

## Миграция на веб-интерфейс

- [x] Этап 0: исходные проверки, карта сервисов, сценарии и временные фикстуры.
- [x] Этап 1: единое ядро и общий слой выполнения команд.
- [x] Этап 2: независимый Windows backend.
- [x] Этап 3: хранилище и миграция данных.
- [x] Этап 4: HTTP/SSE и административный доступ.
- [x] Этап 5: React в браузере.
- [x] Этап 6: Windows portable/tray (реализация; чистая Windows — приёмка этапа 7).
- [ ] Этап 7: Electron удалён, автоматическая приёмка готова; ручная чистая Windows ещё впереди.
- [ ] Этап 8: простой первый запуск — установка рядом с менеджером и единый вход admin/admin; всё управление через веб.
- [ ] Этап 9: Linux/Wine/Docker после Windows-приёмки и этапа 8.

Подробности: [план](docs/WEB_MIGRATION_PLAN.md),
[исходное состояние и ограничения покрытия](docs/WEB_MIGRATION_BASELINE.md).
Следующий этап реализации — [этап 8](docs/WEB_MIGRATION_PLAN.md#этап-8-простой-первый-запуск-и-управление-через-веб):
без ручного редактирования JSON и чтения токенов; Linux начинается только после него.
Исходные lint/typecheck, 57 unit-тестов, build и 2 Electron E2E прошли;
format:check выявил 119 файлов, сборка предупреждает о крупном renderer-чанке.
Реальная игра и переносимость на чистую Windows пока не проверены.

После выделения фикстур lint, 57 тестов и build (включая typecheck) повторно прошли;
format:check сообщает о 115 оставшихся исходных файлах. Итог этапа 0 работоспособен
в пределах проверенных unit- и Electron-сценариев.

Этап 1 завершён: runtime и тесты используют доменные модули, дубликаты удалены;
IPC, трей и фоновые сценарии подключены к общему исполнителю команд.
Отчёт: [docs/WEB_MIGRATION_STAGE_1.md](docs/WEB_MIGRATION_STAGE_1.md).
Lint — 0 ошибок/предупреждений, 98 тестов и build/typecheck прошли;
Electron E2E — 2/2. Исходный долг форматирования — 82 файла; крупный renderer-чанк остаётся.
Работа была остановлена на границе этапа 1 перед отдельным продолжением.

Этап 2 завершён: Application получает явные зависимости; Node entry point работает
без Electron, оба host используют общий runtime и защиту каталога данных.
electron-log заменён независимым журналом с ротацией и маскированием.
Отчёт: [docs/WEB_MIGRATION_STAGE_2.md](docs/WEB_MIGRATION_STAGE_2.md),
запуск: [docs/BACKEND.md](docs/BACKEND.md).
Lint — 0 ошибок/предупреждений, 115 тестов и build/typecheck прошли;
Electron E2E — 2/2. DPAPI, миграция данных, HTTP/SSE и portable ещё не реализованы.
Остались 76 файлов исходного долга форматирования и renderer-чанк 585.99 kB.
Работа была остановлена на границе этапа 2 перед отдельным продолжением.

Этап 3 завершён: формат настроек v2 с backend/UI-секциями, DPAPI CurrentUser для Node,
миграция копированием с обязательным повторным вводом пароля и подключение каталогов
через локальную конфигурацию. Источник Electron не перезаписывается.
Отчёт: [docs/WEB_MIGRATION_STAGE_3.md](docs/WEB_MIGRATION_STAGE_3.md).
149 тестов, lint (0 ошибок/предупреждений), typecheck/build и Electron E2E 2/2 прошли.
Остались исходный долг форматирования в 74 файлах и renderer-чанк 585.99 kB.
Работа остановлена на границе этапа 3; HTTP/SSE и этап 4 не начаты.

Этап 4 завершён: Fastify HTTP API, административная настройка по локальному токену,
серверные cookie-сессии, Host/Origin/CSRF, общий реестр web-команд и исполнитель ядра.
Пароль игры не выдаётся через HTTP; отдельная команда различает keep/replace/clear.
Операции имеют ID, результат, прогресс и отмену SteamCMD; запросы дедуплицируются в runtime.
SSE имеет bounded replay, heartbeat, snapshot cursor и resync.
Отчёт: [docs/WEB_MIGRATION_STAGE_4.md](docs/WEB_MIGRATION_STAGE_4.md),
протокол: [docs/HTTP_API.md](docs/HTTP_API.md).
169 тестов в 23 файлах, lint (0 ошибок/предупреждений), typecheck/build и Electron E2E 2/2 прошли.
format:check сохраняет исходный долг в 74 файлах; renderer-чанк — 585.99 kB.
Работа остановлена на границе этапа 4. Браузерный React UI, файловый обмен и этап 5 не начаты.

Этап 5 завершён: React собирается обычным Vite и открывается через Node backend без preload;
добавлены вход администратора, состояние соединения, SSE/reconnect, веб-подтверждения и
сохранение черновиков. INI/ZIP передаются через ограниченный staging, экспорт — потоком;
одноразовые downloads привязаны к сессии, временные файлы очищаются.
Локальный installDirectory задаёт пустую папку новой установки; произвольные пути из браузера
не принимаются. Config/preferences имеют ревизии, пароль не выдаётся через HTTP.
Отчёт: [docs/WEB_MIGRATION_STAGE_5.md](docs/WEB_MIGRATION_STAGE_5.md),
запуск: [docs/WEB_UI.md](docs/WEB_UI.md).
189 тестов в 27 файлах, lint (0 ошибок/предупреждений), typecheck/build,
Browser E2E 1/1 и Electron E2E 2/2 прошли. Остался format-долг в 58 исходных файлах;
главные UI-чанки — около 700 kB. Реальная игра и portable не проверены.
Работа остановлена на границе этапа 5; этап 6 (Windows portable/tray) не начат.

Этап 6 реализован: native Windows/.NET tray-launcher без Electron, bundled Node x64,
portable ZIP, приватный stdin/stdout shutdown и health с проверкой instance.
Повторный запуск сигнализирует текущему launcher; чужой сервис на порту не открывается.
Добавлены меню трея и явный HKCU autostart; тесты настройки ОС не меняют.
Отчёт: [docs/WEB_MIGRATION_STAGE_6.md](docs/WEB_MIGRATION_STAGE_6.md),
инструкция: [docs/PORTABLE_WINDOWS.md](docs/PORTABLE_WINDOWS.md).
204 теста в 29 файлах, lint (0 ошибок/предупреждений), typecheck/build и portable ZIP
прошли; распакованный ZIP дважды прошёл smoke без системного Node в PATH.
Browser E2E 1/1, Electron E2E 2/2. Сохраняются 58 исходных format-долгов и UI-чанки около 700 kB.
Чистая Windows, ручные клики трея/фактический вход с autostart ещё не проверены.
Полное удаление Electron из зависимостей, preload/IPC и сборки **предусмотрено этапом 7**.
Работа остановлена на границе этапа 6; этап 7 не начат. Игра/depot/saves и настройки ОС не трогались.

Этап 7 — код и автоматическая приёмка готовы: Electron/preload/IPC и сборочные зависимости
удалены; остаются Node backend, браузерный React UI и native Windows launcher.
Playwright по умолчанию браузерный: 5/5 (навигация, backup/restore, внешний INI edit,
offline/reconnect и restart backend). Unit/integration — 197/197 в 28 файлах;
10 тестов удалённого IPC/native-dialog заменены 3 browser force-stop проверками.
Lint — 0/0, typecheck/build/portable ZIP и два smoke без системного Node PATH прошли.
Обновлены инструкции и правила слоёв, добавлен [откат portable](docs/PORTABLE_UPGRADE.md).
Отчёт: [этап 7](docs/WEB_MIGRATION_STAGE_7.md). Остались 53 исходных format-долга и chunk 700.24 kB.
**Этап не закрыт полностью:** чистая Windows, ручной tray/autostart и другой пользователь
не проверены. Windows-релиз не опубликован; этап 8 не начат. Игра/depot/saves и ОС/сеть не трогались.

Упрощение входа (2026-12-28): реализован отдельный согласованный вариант без admin/admin —
первый пароль задаётся через native launcher без копирования токена; в браузере есть
«Запомнить вход» на 30 дней с отзывом при logout. HTTP setup-token для standalone/remote
сохранён. Проверки: lint 0/0, typecheck/build, 214 тестов в 30 файлах, Browser E2E 6/6,
portable ZIP и два smoke без системного Node PATH прошли. Главный UI chunk 700.90 kB,
53 исходных format-долга остаются. Это не закрывает добавленный выше этап 8 с автокаталогами
и управлением учётными данными; его план не изменён. Ручная Windows-приёмка ещё требуется.
