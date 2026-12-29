# Spec Delta

## MODIFIED Requirements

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
