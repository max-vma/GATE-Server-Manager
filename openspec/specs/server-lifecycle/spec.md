# server-lifecycle

## Purpose

Фиксирует безопасное управление одной установкой игрового сервера: запуск, наблюдение,
идентичность процесса, восстановление управления и принудительное завершение. Создание
процесса, Query-ответ и сохранение мира — разные факты, не заменяющие друг друга.

## Requirements

### Requirement: Query determines readiness

После spawn сервер SHALL оставаться starting/ready=false до положительного Query.
Мониторинг сообщает наблюдения, а состоянием владеет server. Потеря Query не объявляется
завершением существующего процесса; положительный Query не доказывает игровое подключение
или доступность из интернета. Progress установки отделён от состояния игры.

#### Scenario: Process exists but Query is absent

- **WHEN** EXE запущен и наблюдается, но Query не отвечает
- **THEN** readiness не подтверждается, backend health не заменяет Query

### Requirement: Verify process identity

Операции над процессом SHALL проверять executable, PID и время создания, не принимать PID из браузера и не присваивать произвольный внешний процесс. На Windows драйвер использует фиксированный PowerShell/helper, argv-массив и shell:false. На Linux драйвер запускает Windows executable через Wine с argv-массивом и shell:false и проверяет идентичность реального игрового процесса, а не только wrapper-процесса Wine. Игра запускается без интерактивной консоли; логи читаются из файлов.

#### Scenario: PID reused by another process

- **WHEN** PID совпал, но exe или время создания отличаются
- **THEN** процесс не признаётся принадлежащим этой установке и не завершается

#### Scenario: Manager restarts while game remains alive

- **WHEN** сохранённая идентичность подтверждается после restart менеджера
- **THEN** восстановлено управление тем же процессом, но Query проверяется заново

#### Scenario: Linux Wine wrapper remains after game exits

- **WHEN** Wine wrapper ещё существует, но игровой executable больше не работает
- **THEN** backend не считает игру работающей только по наличию wrapper-процесса

### Requirement: Recover management without stale readiness

Recovery SHALL заново сверять сохранённую идентичность и возвращать подтверждённую
игру в starting без унаследованной readiness. Неизвестный внешний процесс переводит
управление в unknown, не принимается как свой и не допускает конфликтующий запуск.
Конфигурация наблюдаемого запуска хранится без пароля.

#### Scenario: Manager restarts while game remains alive

- **WHEN** сохранённая идентичность подтверждается после restart менеджера
- **THEN** восстановлено управление тем же процессом, но Query проверяется заново

#### Scenario: External process detected

- **WHEN** найден процесс этой установки без подтверждённого владения
- **THEN** приложение не присваивает его и сообщает о необходимости ручной проверки

### Requirement: Guard launch and optional update

Запуск SHALL требовать stopped state, отсутствие внешнего процесса, ожидаемый EXE,
доступный секрет и отсутствие конфликтов UDP-портов. Если включён updateBeforeStart,
обновление завершается до запуска; его отказ или начавшийся shutdown не допускают spawn.
Аргументы игры строятся адаптером, а пароль маскируется в предпросмотре и логах.

#### Scenario: Update or secret check fails

- **WHEN** обязательное обновление неуспешно либо сохранённый секрет заблокирован
- **THEN** игровой процесс не запускается с устаревшим или молча пустым паролем

### Requirement: Confirm force termination without promising save

Force-stop SHALL требовать явного подтверждения и повторной проверки идентичности
под общим lock. Перед действием показывается Force World Save в игре и предупреждение
о возможной потере прогресса. Принудительное Process.Kill не считается save-and-exit;
отмена оставляет игру работать. Трей не содержит игровых start/stop команд.

#### Scenario: User cancels termination

- **WHEN** пользователь отклоняет веб-подтверждение
- **THEN** игровой процесс не завершается

#### Scenario: Force termination is accepted

- **WHEN** пользователь подтвердил и идентичность снова проверена
- **THEN** завершается только принадлежащий процесс, без обещания сохранения мира

### Requirement: No unverified graceful restart

При отсутствии подтверждённого механизма graceful stop приложение SHALL возвращать
GRACEFUL_UNCONFIRMED, а не обходить это ограничение перезапуском активной игры.
GenerateConsoleCtrlEvent с CTRL_CLOSE_EVENT не используется как рабочий механизм.
RCON/CLI save, управление банами и гарантированное внешнее сохранение не обещаются.

#### Scenario: Restart requested for a live game

- **WHEN** restart требует неподтверждённой мягкой остановки
- **THEN** операция отклоняется, не маскирует force-kill под безопасный рестарт

### Requirement: Bounded automatic restart

Автоперезапуск SHALL выполняться через тот же executor, только если включён и процесс
не активен. Backoff начинается с 5 s и удваивается до 120 s, ограничен числом попыток.
Ручная остановка не инициирует авторестарт; shutdown отменяет таймеры. Наблюдение нового
запуска снова требует Query, не наследуя готовность предыдущего процесса.

#### Scenario: Restart attempts exhausted

- **WHEN** достигнут настроенный предел попыток
- **THEN** дальнейший автоматический запуск не выполняется и пишется предупреждение

## References

- [Server](../../../src/main/server/index.ts), [policy](../../../src/main/server/policy.ts),
  [scheduler](../../../src/main/server/restart-scheduler.ts), [monitoring](../../../src/main/monitoring/index.ts).
- [Process tests](../../../tests/process.test.ts), [monitoring tests](../../../tests/monitoring.test.ts),
  [restart tests](../../../tests/restart-scheduler.test.ts), [Windows tests](../../../tests/windows-process.test.ts),
  [UI confirmation tests](../../../tests/browser-actions.test.ts).
- [Источники и ограничения подтверждения](../../../docs/RESEARCH.md),
  [приёмка реальной игры](../../../docs/TESTING.md), [выход менеджера](../backend-runtime/spec.md).
