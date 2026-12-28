# GATE Server Manager

Открытый менеджер выделенного сервера **Abiotic Factor** для **Windows**.
Node backend управляет сервером, React-интерфейс работает в браузере, Windows launcher — в трее.
Electron не используется.

## Запуск из исходников

Нужны Windows, Node.js 24+ и pnpm 12.30.1.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm backend --config "D:\GATE\backend.json"
```

Минимальный локальный `backend.json` (абсолютные пути):

```json
{ "dataDirectory": "D:/GATE-data" }
```

Откройте http://127.0.0.1:3210/. Первичная настройка требует локального файла
`D:/GATE-data/admin-setup-token` и нового пароля администратора. Запуск backend не запускает игру.
`pnpm dev --config "D:\GATE\backend.json"` пересобирает проект и запускает тот же backend;
hot reload не предусмотрен. Каталоги установки задаются в локальном JSON, не из браузера.

- [Backend, подключение установки и миграция старых данных](docs/BACKEND.md).
- [Интерфейс, файловый обмен и ограничения](docs/WEB_UI.md).
- [HTTP/SSE, сессии и HTTPS reverse proxy](docs/HTTP_API.md).
- [Архитектура](docs/ARCHITECTURE.md), [план и состояние](ROADMAP.md).

Проверочный portable ZIP без Electron: `pnpm dist:portable`.
[Запуск через GATE.exe, трей и ограничения](docs/PORTABLE_WINDOWS.md).
При первом открытии панели через launcher задайте пароль в локальном окне — копировать
setup-токен не нужно. Затем войдите в браузере; «Запомнить вход на этом компьютере»
сохраняет вход на 30 дней, включая перезапуски backend. «Выйти» отзывает сохранённый вход.
Пользователю ZIP не нужны Node/pnpm. Установщик больше не собирается.
[Обновление, миграция и откат](docs/PORTABLE_UPGRADE.md).
Чистая Windows и ручная приёмка трея ещё не подтверждены; релиз не опубликован.

Проверки: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:web`.
Перед первым E2E: `pnpm exec playwright install chromium`. Тесты используют временные фикстуры.

> Проект в разработке. Перед остановкой сервера сохраните мир через **Force World Save** в игре:
> пока менеджер завершает процесс принудительно, после вашего подтверждения.

Идеи, сообщения об ошибках и pull request приветствуются!
