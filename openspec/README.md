# OpenSpec: требования и очередь решений

Этот каталог разделяет подтверждённое текущее поведение и ещё не согласованные планы.
Спецификации ниже описывают существующие контракты; наличие сценария или теста не означает
ручную приёмку целевой среды. Результаты и открытая матрица проверок находятся в
[TESTING](../docs/TESTING.md), внешние игровые/платформенные источники — в
[RESEARCH](../docs/RESEARCH.md). OpenSpec CLI не нужен пользователям portable.

## Карта текущих спецификаций

| Область                              | Спецификация                                                 | Владелец контрактов                                                  |
| ------------------------------------ | ------------------------------------------------------------ | -------------------------------------------------------------------- |
| Runtime backend и системные операции | [backend-runtime](specs/backend-runtime/spec.md)             | executor, lock, guard и drain; браузер не владеет жизнью игры        |
| HTTP API и транспорт                 | [http-api](specs/http-api/spec.md)                           | allowlist, Host/Origin, session/CSRF/instance, операции, SSE и файлы |
| Вход администратора                  | [administrator-auth](specs/administrator-auth/spec.md)       | пароль панели, сессии и remembered devices                           |
| Установка сервера                    | [server-installation](specs/server-installation/spec.md)     | каталоги, установка, progress/cancel/retry                           |
| Жизненный цикл сервера               | [server-lifecycle](specs/server-lifecycle/spec.md)           | Query readiness, идентичность, restart и force-stop                  |
| Настройки и секреты                  | [configuration-storage](specs/configuration-storage/spec.md) | Settings, INI, DPAPI и миграция данных                               |
| Миры и резервные копии               | [worlds-backups](specs/worlds-backups/spec.md)               | остановленное состояние, ZIP, backup и restore                       |
| Браузерный клиент                    | [browser-client](specs/browser-client/spec.md)               | snapshot/reconnect, черновики, подтверждения и файловый UX           |
| Windows portable                     | [windows-portable](specs/windows-portable/spec.md)           | состав ZIP, native launcher, tray, перенос и rollback                |
| Сетевые интеграции игры              | [network-integration](specs/network-integration/spec.md)     | UDP, Query и принадлежащие приложению UPnP mappings                  |

## Очередь будущих решений и приёмки

Пункты ниже не являются принятыми требованиями, реализованными возможностями или
разрешением на опасные операции. Для изменения поведения нужно отдельное согласование
объёма и OpenSpec change. Текущий продукт не сбрасывает администратора на общий пароль.

### Windows-приёмка и незавершённая работа этапа 8

- Этап 7 автоматизирован, но ручная приёмка чистой Windows остаётся открытой: первый пароль,
  tray/autostart, crash/recovery, другая учётная запись, upgrade/rollback и сохранность данных.
- Автоматические каталоги и явная веб-установка реализованы. Подключение существующей
  установки остаётся через локальный `backend.json`; веб-выбор произвольной папки отсутствует.
- Изменение credentials ещё не реализовано и требует отдельного решения о первом входе,
  изменении логина/пароля, проверке текущего пароля, атомарности, отзыве сессий и remembered
  devices, rate limit, remote access, совместимости и тестах. Существующих администраторов
  нельзя автоматически сбрасывать.
- Сохранённое в исходном плане предложение `admin/admin` не согласовано с работающим
  password-only native setup. Если оно будет обсуждаться, отдельно решить локальные
  ограничения доступа, включая поведение за reverse proxy; не считать защиту только
  предупреждением в UI. Пароль панели не смешивать с игровым паролем.
- Открытые проверки этапа 8: тесты первого входа без token, смены credentials/отказа старых
  сессий, сохранения после restart, запрета удалённого доступа при стандартных данных и
  сквозной набор typecheck/lint/tests/build/portable/browser. Статусы проверок — в TESTING.

### Возможное направление Linux/Wine/Docker

Рассматривать только после ручной Windows-приёмки и согласования этапа 8. Windows depot и
официальный dedicated server не превращают Docker в готовый Linux runtime; Wine исследовать
отдельно. Перед началом потребуются решения и испытания для:

- прототипа SteamCMD Windows depot + Wine, Query readiness, логов и проверки идентичности
  именно игрового процесса, а не PID Wine launcher;
- Linux process-tree/stop/metrics/recovery и отдельной SteamCMD/runtime проверки;
- регистра путей, прав, UID/GID, ссылок и атомарной записи;
- одного непривилегированного backend/server без Docker socket и privileged, без depot в
  image и с явной установкой игры;
- постоянных volumes для данных менеджера, игры, Wine prefix и backups;
- Compose TCP/UDP ports, healthcheck/restart policy/stop timeout, SIGTERM/PID 1 и дочерних
  процессов;
- отдельного SecretStorage provider: ключ поступает извне, не хранится рядом с ciphertext
  по умолчанию и не вводится plaintext-полем settings;
- отключённого по умолчанию UPnP, различения адреса контейнера/публичных портов/внешнего
  адреса и отсутствия ложного вывода о доступности хоста;
- stdout/stderr с маскированием, сохранности backups/volumes, CI/smoke и повторного запуска.

Остановка контейнера завершает процессы; она не эквивалентна Windows-выходу менеджера,
оставляющему игру работать, и не доказывает сохранение мира. Apple Silicon/ARM64 потребует
отдельной матрицы. Эти пункты — условия будущего исследования, не обещание поддержки.

### Технический долг и вопросы для перепроверки

- Исходный долг форматирования Prettier, размер UI chunk и deprecated production packages /
  peer range ESLint у React/a11y plugins; не считать это результатами текущего прогона.
- Завершить EN-локализацию; отдельно проверить error boundary, loading states и Windows
  notifications.
- Перепроверить на текущем коде старые замечания: старт при отказе PowerShell/CIM или
  SecretStorage; отказ installation inspection без потери snapshot; большие списки миров;
  SteamCMD «already up to date».
- Проверить полноту retention/prune и граничного ZIP coverage (duplicates, encryption,
  file count). Старые unchecked пункты сами по себе не доказывают дефект.
- Проверить размер portable и влияние renderer-only dependencies на runtime.
- Провести отдельную приёмку HTTPS proxy/WAN и больших медленных uploads. Описанные лимиты
  не означают подтверждённую работу реального proxy или WAN.

### Вне текущей поставки

Windows service, updater, подпись EXE, macOS, ARM64, несколько серверов, удалённые агенты,
пользовательские роли, плагины и смена языка backend не входят в текущий объём. RCON, баны
и безопасный save-and-exit не обещаются без подтверждённого механизма игры; границы
источников и испытаний указаны в [RESEARCH](../docs/RESEARCH.md) и [TESTING](../docs/TESTING.md).
Реальные saves/depot/игра, изменения ОС/сети и публикация релиза требуют отдельного согласия.
