# backend-runtime

## Purpose

Определяет владение системными операциями и жизненным циклом менеджера GATE на Windows.
Браузер — клиент типизированного API, а не владелец файлов, процессов или фоновых операций.
Спецификация фиксирует существующее поведение; статус испытаний хранится отдельно.

## Requirements

### Requirement: Backend owns system operations

Системные действия SHALL выполняться backend через явные типизированные команды.
UI не получает произвольных команд, исполняемых файлов, PID или путей для выполнения.
Shared не зависит от Node/платформы/UI, ядро не зависит от backend/renderer, а backend
и адаптеры не зависят от React. Исторические имена main/renderer не означают Electron;
legacy DesktopActions остаётся внутренним контрактом, а не публичным транспортом.
Создание дочерних процессов SHALL использовать массив argv и shell:false.

#### Scenario: Browser requests a system action

- **WHEN** браузер запускает установку или управление игрой
- **THEN** backend принимает только опубликованную операцию и валидированный вход,
  а доступ к ОС остаётся за backend

#### Scenario: Native dialog is requested from headless host

- **WHEN** внутренний сценарий запрашивает неподдерживаемый desktop-эффект
- **THEN** host отклоняет его с DESKTOP_UNAVAILABLE, не подменяя действие согласием

### Requirement: Shared command execution

Изменяющие команды SHALL использовать общий executor и OperationLock, независимо
от источника: HTTP, планировщик backup или автоперезапуск. Схемы входов проверяются до
обработчика; stopped-only действия подтверждают остановку. Составной сценарий не
захватывает ту же блокировку повторно. Чтения и отмена SteamCMD доступны во время
изменяющей операции. Ошибки нормализуются, а известные секреты маскируются.

#### Scenario: Concurrent mutations

- **WHEN** другая вкладка или планировщик выполняет конфликтующее действие при занятом lock
- **THEN** одновременная запись не допускается; операция получает BUSY

#### Scenario: Reading or cancelling an installation

- **WHEN** SteamCMD выполняется под lock
- **THEN** чтение статуса и отмена принадлежащей установки не блокируются этим lock

### Requirement: Exclusive data ownership

Backend SHALL захватывать эксклюзивный guard канонического локального dataDirectory. В Windows это named pipe, не принимающий управляющих команд; в Linux используется эквивалентный локальный guard, исключающий одновременное владение тем же каталогом. Второй владелец получает DATA_DIRECTORY_BUSY. Освобождение guard после аварии не означает сохранности незавершённых операций. Сетевые каталоги и межмашинная распределённая блокировка не поддерживаются.

#### Scenario: A second backend uses the same data directory

- **WHEN** другой экземпляр уже владеет тем же каноническим каталогом
- **THEN** новый backend отказывает в запуске, не присваивая чужие данные/процессы

#### Scenario: Initialization fails

- **WHEN** ошибка возникает после захвата guard
- **THEN** runtime выполняет cleanup и освобождает своё владение

#### Scenario: Linux backend uses a local data directory

- **WHEN** Linux backend запускается с локальным dataDirectory
- **THEN** он захватывает эксклюзивный Linux-совместимый guard и отказывает второму владельцу этого каталога

### Requirement: Drain without implicit game termination

Штатное завершение SHALL прекратить приём новых команд, отменить принадлежащий SteamCMD,
дождаться lock/мониторинга и записи журналов, остановить планировщики/UPnP renewal и
освободить guard. Зависшую системную операцию нельзя объявлять успешно завершённой или
принудительно прерывать ради ускорения drain. Выход backend SHALL NOT сохранять или
останавливать игру. Закрытие браузера не завершает backend и не отменяет принятую операцию.

#### Scenario: Shutdown during installation

- **WHEN** менеджер завершает работу при активной установке
- **THEN** новые записи отклоняются с BACKEND_STOPPING, принадлежащая установка отменяется,
  а guard остаётся занят до завершения drain

#### Scenario: Manager exits with a live game

- **WHEN** игровой процесс подтверждён и менеджер закрывается
- **THEN** игра может остаться запущенной, мониторинг/авторестарт/UPnP renewal прекращаются;
  сохранение мира и безопасный save-and-exit не заявляются

### Requirement: Bounded local diagnostics

Backend SHALL хранить ограниченный JSONL-журнал dataDirectory/logs/main.log с ротацией
1 MiB и тремя архивными файлами, ограниченной очередью и маскированием секретов до усечения.
Сам запуск entry point не вызывает server.start или загрузку depot; старое предпочтение
startServerOnLaunch не применяется автоматически. Восстановленная серверная автоматизация
работает по сохранённым настройкам, не создавая отдельный обход executor.

#### Scenario: Startup with saved automation preferences

- **WHEN** backend инициализирован
- **THEN** запускаются мониторинг/планировщики, но новый игровой процесс и SteamCMD
  не запускаются только из-за входа в entry point

## References

- Реализация: [runtime](../../../src/main/runtime.ts), [executor](../../../src/main/commands/executor.ts),
  [композиция](../../../src/main/application.ts), [file sink](../../../src/main/logging/file-sink.ts).
- Проверки: [backend runtime](../../../tests/backend-runtime.test.ts),
  [commands](../../../tests/commands.test.ts), [built entry](../../../tests/backend-entry.test.ts).
- Смежные контракты: [HTTP](../http-api/spec.md), [игровой процесс](../server-lifecycle/spec.md).
- Матрица и реальные результаты: [TESTING](../../../docs/TESTING.md); наличие сценария не означает ручную приёмку.
