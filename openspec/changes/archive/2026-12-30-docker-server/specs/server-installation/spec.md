# Spec Delta

## ADDED Requirements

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
