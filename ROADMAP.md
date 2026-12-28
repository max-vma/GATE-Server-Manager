# Дорожная карта

## Ближайшие этапы

- [x] Этапы 0–6: единое ядро, Windows backend, Settings v2/DPAPI, HTTP/SSE,
      браузерный React UI и portable/tray.
- [ ] Этап 7: Electron удалён, автоматическая приёмка реализована;
      остаётся [ручная Windows-приёмка](docs/TESTING.md#ручная-приёмка-windows).
- [x] Локальное создание первого пароля через launcher и опциональный сохранённый вход.
- [ ] Этап 8: автоматические каталоги, установка через веб и настройки администратора.
      Каталоги и веб-установка реализованы; настройки администратора ещё нет.
      Требование admin/admin расходится с текущим native setup; перед изменением входа согласовать.
- [ ] Этап 9: Linux/Wine/Docker после Windows-приёмки и этапа 8.

Детальные требования: [план](docs/WEB_MIGRATION_PLAN.md). Текущая реализация:
[архитектура](docs/ARCHITECTURE.md). Результаты проверок: [TESTING](docs/TESTING.md).
Релиз не опубликован; реальная игра, Steam depot и настоящие saves не прошли приёмку.

## Технический долг и оставшиеся вопросы

- [ ] Устранить исходный долг Prettier, крупный UI chunk и предупреждения зависимостей
      (deprecated production packages и peer range ESLint у React/a11y plugins).
- [ ] Завершить EN-локализацию; проверить error boundary, loading states и уведомления Windows.
- [ ] Перепроверить незакрытые замечания старого ревью на текущем коде: старт при отказе
      PowerShell/CIM или SecretStorage, отказ installation inspection без потери snapshot,
      большие списки файлов миров и SteamCMD «already up to date».
- [ ] Проверить retention/prune и граничные ZIP-сценарии (дубликаты, шифрование, число файлов)
      на полноту покрытия; не считать старые unchecked-задачи доказательством дефекта.
- [ ] Проверить размер portable: renderer-only зависимости не должны раздувать runtime.
- [ ] Отдельная приёмка HTTPS proxy/WAN и больших медленных uploads; лимиты описаны в
      [HTTP API](docs/HTTP_API.md#файловый-обмен).

Windows service, автообновление, подпись EXE и macOS/ARM64 остаются вне текущей поставки.
RCON, баны и безопасный save-and-exit не обещаются без подтверждённых механизмов игры;
источники и ограничения: [RESEARCH](docs/RESEARCH.md), [KNOWN_LIMITATIONS](docs/KNOWN_LIMITATIONS.md).
