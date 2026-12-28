# windows-portable

## Purpose

Описывает комплектность и запуск portable-поставки Windows, границу native launcher и
backend, а также ограничения переноса, обновления и отката. Правила HTTP и credentials
определяют [http-api](../http-api/spec.md) и [administrator-auth](../administrator-auth/spec.md);
этот документ не объявляет ручную приёмку Windows завершённой.

## Requirements

### Requirement: Portable package is self-contained for its documented Windows target

Portable ZIP SHALL содержать native GATE launcher, bundled Node runtime, backend/UI,
production dependencies, ресурсы и пользовательские инструкции. Для запуска целевой
поставки не требуется системный Node, pnpm, Electron или SDK. Сборка берёт Node с машины
сборки и фиксирует его версию и SHA-256 в build metadata; она не скачивает игровой depot,
не публикует release и не включает саму игру.

#### Scenario: Start without system Node

- **WHEN** portable запускается из распакованной папки без Node в PATH
- **THEN** launcher использует runtime из поставки и backend проходит собственный health check

### Requirement: Native launcher authenticates and verifies its backend instance

Launcher SHALL проверять private handshake и HTTP health с совпадающим instance.
Чужой listener не считается backend; health backend не подтверждает готовность игры.
Запуск выполняется с `shell:false`; приватный секрет передаётся через stdin/handles, не
через argv, environment, URL или журналы.

#### Scenario: Foreign process owns the HTTP port

- **WHEN** порт занят посторонним listener
- **THEN** launcher отказывает в запуске и не связывается с чужой панелью

#### Scenario: Backend health succeeds

- **WHEN** launcher подтверждает instance backend по handshake и HTTP health
- **THEN** это подтверждает только готовность backend, не Query-readiness игрового сервера

### Requirement: Launcher ownership and tray actions are bounded

Повторный запуск из той же папки SHALL передать запрос существующему launcher; закрытие
браузера не закрывает менеджер. Tray не управляет игрой и не SHALL принудительно убивать
backend или обещать сохранение игры при выходе.

Tray SHALL позволять открывать панель/журналы и явно менять автозапуск для текущего
пользователя. По умолчанию он выключен, чужая запись не перезаписывается. Выход ожидает drain.

#### Scenario: Second launcher invocation

- **WHEN** пользователь запускает GATE.exe повторно из той же папки
- **THEN** запрос передаётся уже работающему launcher, второй backend не создаётся

#### Scenario: User exits from tray

- **WHEN** пользователь подтверждает выход из tray
- **THEN** launcher запрашивает штатное завершение backend и не обещает остановку или сохранение игры

### Requirement: Portable data is separate from replaceable application files

Конфигурация, data, server, SteamCMD и backups SHALL оставаться отдельными от файлов
программы. Перенос не переносит доступ к DPAPI между учётными записями или машинами.
Перед upgrade пользователь сохраняет независимую копию и устанавливает новую версию
отдельно. Совместимость будущих версий не гарантируется; updater отсутствует.

#### Scenario: Move portable data to another Windows account

- **WHEN** DPAPI secret недоступен другой учётной записи
- **THEN** требуется повторный ввод пароля; ciphertext не разблокируется обходом защиты

### Requirement: Rollback uses an isolated pre-upgrade copy

Откат SHALL использовать сохранённую до обновления программу вместе с её отдельной
предобновленческой копией настроек и данных. Старая версия не направляется на каталог,
который уже изменён новой версией; одновременное управление одной игрой исключается.
Restore игрового мира является отдельной подтверждаемой операцией при остановленной игре
и не выполняется автоматически при откате менеджера.

#### Scenario: Roll back after an upgrade

- **WHEN** новая portable-версия требует отката
- **THEN** запускается старая версия с изолированной копией её прежних данных, без автоматического отката игрового мира

## References

- [Native launcher](../../../windows/Program.cs), [backend process](../../../windows/BackendProcess.cs), [single instance](../../../windows/SingleInstance.cs), [tray](../../../windows/TrayContext.cs), [private channel](../../../src/backend/launcher-channel.ts), [backend entry](../../../src/backend/start.ts).
- [Portable build](../../../scripts/build-portable.ps1), [portable smoke script](../../../scripts/test-portable.ps1), [native launcher tests](../../../tests/launcher-native.test.ts), [private channel tests](../../../tests/launcher-channel.test.ts), [backend entry tests](../../../tests/backend-entry.test.ts).
- [Windows guide](../../../docs/PORTABLE_WINDOWS.md), [upgrade and rollback guide](../../../docs/PORTABLE_UPGRADE.md), [DPAPI storage](../configuration-storage/spec.md), [server lifecycle](../server-lifecycle/spec.md), [test evidence](../../../docs/TESTING.md).
