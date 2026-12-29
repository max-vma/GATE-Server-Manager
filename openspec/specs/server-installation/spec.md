# server-installation

## Purpose

Определяет подготовку каталогов и установку Abiotic Factor через backend без ручного
выбора папки в браузере, не смешивая установку, игровой процесс и управление данными.
Игровые факты и URL происходят из адаптера и датированных источников, не из UI.

## Requirements

### Requirement: Deterministic default layout

Для новых настроек backend SHALL определять базу по entry point: рядом с GATE.exe в
portable, корень проекта при запуске из исходников, независимо от cwd/config location.
data/server/backups — отдельные подпапки; steamcmd подготавливается только при установке.
Backend создаёт и проверяет необходимые writable-каталоги; браузер не задаёт базовый путь.

#### Scenario: First start with another working directory

- **WHEN** новый backend запущен из другого cwd, в том числе с кириллицей/пробелами в базе
- **THEN** пути остаются привязаны к entry point, сервер/архивы не попадают в папку cwd

### Requirement: Explicit and legacy references remain compatible

Явные installDirectory/serverDirectory/backupDirectory SHALL иметь приоритет; оба
installation-варианта одновременно запрещены. Сохранённые пути не перемещаются:
старый backup fallback остаётся data/backups, существующий data/steamcmd используется
дальше. Неизвестные поля/относительные пути и backend.json >64 KiB отклоняются.

#### Scenario: Existing settings are opened after upgrade

- **WHEN** настройки содержат старые пути
- **THEN** они не сбрасываются на новые defaults, файлы игры/миров/архивов не перемещаются

#### Scenario: Explicit directory attachment

- **WHEN** оператор задаёт serverDirectory или installDirectory локально
- **THEN** каталог должен существовать; serverDirectory требует ожидаемый EXE,
  installDirectory допускает пустой каталог, ожидаемый EXE либо валидный GATE retry

### Requirement: Protected directory boundaries

Backend SHALL отвергать drive roots, системные папки, links/junctions, обход путей,
пересечение installation/backup и запись в data/migration source. В базе менеджера
разрешены только точные управляемые server/backups, не общее снятие защиты. Отсутствие
прав записи не приводит к молчаливому выбору другого места.

#### Scenario: Unknown or unsafe destination

- **WHEN** целевой каталог защищён, связан ссылкой либо содержит неизвестные файлы без EXE/метки
- **THEN** установка отклоняется без перезаписи содержимого

### Requirement: Explicit installation distinct from game startup

Запуск backend SHALL NOT скачивать depot или запускать игру. Кнопка «Установить сервер»
вызывает backend installation.install без пути из браузера, готовит SteamCMD и скачивает
dedicated server. Запуск игры — отдельное действие. Обновление/validate требуют остановки;
при наличии Saved до SteamCMD создаётся backup. Readiness не следует из успешной установки.

#### Scenario: Fresh browser session before installation

- **WHEN** оператор открыл панель без нажатия установки
- **THEN** показан готовый фактический путь, но SteamCMD/игра ещё не загружались и не запускались

### Requirement: Retry ownership and cancellation

Backend SHALL помечать принятую установку .gate-installation.json; валидная метка
разрешает повтор частичной загрузки/отмены, включая restart. Пользователь не должен
подделывать метку поверх неизвестных файлов. Отмена затрагивает принадлежащий SteamCMD,
освобождает состояние операции, не объявляет её успешной и не запускает игру.

#### Scenario: Cancel then retry

- **WHEN** загрузка отменена, а оператор явно создаёт новую попытку с новым requestId
- **THEN** частичная управляемая установка может продолжиться без автоматического replay

### Requirement: Bounded SteamCMD preparation

SteamCMD SHALL использовать официальный HTTPS-источник, ограниченные download/staging
и уникальную временную папку. Публикация не перезаписывает существующие файлы; неизвестное
непустое место без steamcmd.exe отклоняется. Пути/EXE повторно проверяются на links;
запуск использует argv-массив, shell:false и windowsHide.

#### Scenario: Directory contains unrelated staging-like files

- **WHEN** steamcmd.exe отсутствует, а каталог содержит чужие extract/download-файлы
- **THEN** подготовка отказывает до fetch/spawn и не удаляет чужое содержимое

### Requirement: Observable and verified installation result

UI SHALL показывать фактический путь, этап/прогресс, журнал, ошибку и доступную отмену.
Успех требует подтверждения SteamCMD, подходящего exit code и ожидаемого EXE;
ошибка/отмена не записывают успешный updatedAt. Установка имеет отдельный progress,
не выдаётся за статус работающей игры. Web folder picker/attachment API отсутствует.

#### Scenario: SteamCMD exits without verified success

- **WHEN** завершение не удовлетворяет проверке успешной установки
- **THEN** операция завершается ошибкой, остаётся возможность явной повторной попытки

### Requirement: Linux installation prepares the Windows game for Wine

В Linux Docker runtime SHALL выполнять явную установку и обновление Windows-сборки dedicated server, пригодной для запуска через Wine, и SHALL подтверждать результат наличием ожидаемого Windows executable и успешным завершением SteamCMD.

#### Scenario: Operator explicitly installs on Linux

- **WHEN** оператор запускает установку в Linux runtime
- **THEN** backend загружает Windows-сборку сервера в управляемый каталог и сообщает успех только после проверки SteamCMD и ожидаемого EXE

#### Scenario: SteamCMD cannot install the Windows depot

- **WHEN** SteamCMD не может получить или подтвердить Windows-сборку
- **THEN** операция завершается ошибкой и не сообщает установку как успешную

### Requirement: Linux SteamCMD operation is cancellable and bounded

Linux-установка SHALL использовать поддерживаемый для Linux SteamCMD runtime, ограничивать загрузку и staging и предоставлять отмену без удаления неизвестных файлов.

#### Scenario: Operator cancels installation

- **WHEN** оператор отменяет установку
- **THEN** принадлежащая операции SteamCMD отменяется, установка остаётся неуспешной и допускает явную повторную попытку

## References

- [Пути](../../../src/backend/managed-directories.ts), [config](../../../src/backend/configuration.ts),
  [метка](../../../src/main/installation-target.ts), [SteamCMD](../../../src/main/steamcmd/index.ts).
- [Path tests](../../../tests/managed-directories.test.ts), [attachment tests](../../../tests/web-installation.test.ts),
  [SteamCMD tests](../../../tests/steamcmd.test.ts), [Browser installation](../../../tests/browser/installation.spec.ts).
- [Источники](../../../docs/RESEARCH.md), [инструкции](../../../docs/BACKEND.md),
  [приёмка реальной игры](../../../docs/TESTING.md), [HTTP](../http-api/spec.md).
