# Spec Delta

## MODIFIED Requirements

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
