# worlds-backups

## Purpose

Определяет сохранность игровых миров и резервных копий при действиях через GATE.
Правила архивных данных не заменяют сессионную защиту файлового транспорта; безопасная
копия требует остановленной игры, а backup настроек не является backup игрового мира.

## Requirements

### Requirement: Stopped-state mutation and explicit destruction

Мутации миров и консистентное создание/восстановление backup SHALL требовать подтверждённой
остановки игры и общий executor/lock. Удаление мира и restore требуют явного подтверждения
и предварительной копии Saved; удаление архива подтверждается как безвозвратное.
Неизвестный внешний процесс не считается безопасно остановленной игрой.

#### Scenario: Restore or world deletion while game is active

- **WHEN** игра работает либо её состояние не позволяет безопасную запись
- **THEN** операция отклоняется до изменения Saved

#### Scenario: Cancelled destructive action

- **WHEN** пользователь отменяет подтверждение удаления/restore
- **THEN** данные мира или архива не изменяются

### Requirement: Backend-controlled world identities

World operations SHALL использовать валидированные идентификаторы, не произвольные
пути из браузера. Поддерживаются list/copy/delete/import/export; импорт передаёт байты
архива, а не локальное имя пути клиента. Пути мира/Sandbox/Admin определяются адаптером;
экспорт не открывает системную папку на компьютере браузера.

#### Scenario: Traversal in a world identifier

- **WHEN** клиент отправляет идентификатор с обходом каталога
- **THEN** валидация отказывает, внешние файлы не читаются и не изменяются

### Requirement: Verified backup publication

Backup SHALL включать Saved и проверяемый manifest с id, датой, server/world name,
версией приложения, причиной и размером. Перед публикацией проверяется архив;
UUID ZIP и JSON sidecar хранятся вместе. Повреждённый/неизвестный sidecar не даёт
молчаливого удаления архива. Нехватка места приводит к отказу, не к непроверенному успеху.

#### Scenario: Backup verification fails

- **WHEN** проверка содержимого/manifest неуспешна
- **THEN** backup не публикуется как подтверждённый, временные данные очищаются

### Requirement: Safe archive extraction

Extractor SHALL проверять пути, links/junctions, CRC, размеры/число записей и отклонять
traversal, case-insensitive дубликаты и шифрованные записи. Общий предел — 100000 записей;
лимит распакованных байтов зависит от операции и места (обычно до 20 GiB), не от доверия
к заявленному размеру ZIP. HTTP-лимиты описаны в http-api и не расширяют extractor.

#### Scenario: Malformed archive

- **WHEN** ZIP содержит небезопасный путь, дубликат, link, неверный CRC или превышает лимит
- **THEN** импорт/restore отказывает без публикации содержимого поверх текущих данных

### Requirement: Staged restore with independent pre-restore backup

Restore SHALL распаковывать архив в staging, сверять id/manifest/Saved/размер и только
затем заменять Saved. При наличии текущих данных создаётся независимый pre-restore backup;
если swap неуспешен, предыдущие данные возвращаются. Перенос/откат менеджера сам по себе
не откатывает игровой мир или depot.

#### Scenario: Valid restore over existing Saved

- **WHEN** архив прошёл проверку и оператор подтвердил restore
- **THEN** текущие данные сначала копируются, после чего выполняется staging swap

#### Scenario: Swap fails

- **WHEN** публикация нового Saved не удалась после отвода старого
- **THEN** прежний Saved восстанавливается, ошибка не объявляется успешным restore

### Requirement: Retention stays separate from acceptance evidence

Настроенный retention SHALL применяться к распознаваемым управляемым копиям, а не
служить основанием удаления неизвестных файлов. Наличие реализации/fixture-тестов
не является доказательством полного покрытия prune, ZIP edge cases или настоящих saves;
открытая перепроверка покрытия и реальная приёмка остаются в очереди/TESTING.

#### Scenario: Unrecognized archive files

- **WHEN** в backup-каталоге найдены неизвестные или повреждённые metadata
- **THEN** их наличие не запускает молчаливое удаление соответствующих чужих архивов

## References

- [Worlds](../../../src/main/worlds/index.ts), [backups](../../../src/main/backups/index.ts),
  [archive extractor](../../../src/main/infra/archives.ts), [path guards](../../../src/main/infra/filesystem.ts).
- [Storage tests](../../../tests/storage.test.ts), [runtime tests](../../../tests/backend-runtime.test.ts),
  [transfer tests](../../../tests/http-transfers.test.ts), [Browser tests](../../../tests/browser/app.spec.ts).
- [HTTP transport](../http-api/spec.md), [INI/settings](../configuration-storage/spec.md),
  [инструкции отката](../../../docs/PORTABLE_UPGRADE.md), [приёмка](../../../docs/TESTING.md).
