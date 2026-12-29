# configuration-storage

## Purpose

Определяет сохранность настроек, INI и игровых секретов GATE, включая Windows DPAPI
и миграцию прежних данных копированием. Административные credentials панели описываются
отдельно; изменение игрового пароля не является изменением пароля администратора.

## Requirements

### Requirement: Revisioned versioned settings

Settings v2 SHALL разделять backend/ui, валидировать данные и сохранять атомарно
с backup и проверкой внешней правки/ревизии. Повреждённый оригинал сохраняется;
восстановление из backup отмечается для проверки пользователем. Будущий формат нельзя
молча переписать старой версией или сбросить на defaults.

#### Scenario: External change or future format

- **WHEN** другая программа изменила документ либо версия схемы новее поддерживаемой
- **THEN** запись отклоняется без перезаписи оригинала

### Requirement: Preserve unknown INI content

Редакторы конфигурации, Sandbox и Admin.ini SHALL сохранять неизвестные секции,
строки/ключи/комментарии и отвергать stale revision. Sandbox-правка привязана к миру;
смена мира не должна перенаправить старый черновик в другой файл. Диапазоны/пути/INI
принадлежат адаптеру Abiotic Factor и подтверждённым источникам.

#### Scenario: Unknown lines and external edit

- **WHEN** пользователь сохраняет форму после внешней правки INI
- **THEN** запись получает EXTERNAL_CHANGE, неизвестные строки не затираются

### Requirement: Public game configuration never returns the secret

HTTP config/snapshot SHALL возвращать публичные поля и passwordSet/passwordLocked,
не plaintext/ciphertext. Пустое поле в форме сохраняет секрет, непустое заменяет;
web.password.change различает keep/replace/clear, clear требует confirmed:true.
Public configuration.save сохраняет envelope даже при недоступном DPAPI.

#### Scenario: Saving without replacing a locked password

- **WHEN** оператор сохраняет публичные настройки с keep
- **THEN** существующий envelope не заменяется пустым, неизвестный пароль не считается снятым

#### Scenario: Explicit password clearing

- **WHEN** оператор отдельно подтвердил clear
- **THEN** требование секрета снимается осознанно; implicit empty-field clear не происходит

### Requirement: Provider-tagged game secret envelope

Секрет в Settings v2 SHALL храниться как provider/ciphertext с passwordRequired;
сериализованный config.password допускает только пустую строку. Plaintext живёт в памяти.
Неподходящий provider, ошибка decrypt или пустой результат сохраняют SECRET_LOCKED,
блокирующий старт до updateBeforeStart; секрет не превращается молча в пустой пароль.

#### Scenario: Unavailable protected game password

- **WHEN** сохранённый пароль не может быть открыт
- **THEN** запуск блокируется до нового пароля или отдельного подтверждённого clear

### Requirement: Windows DPAPI integration

Windows SHALL использовать штатный ProtectedData с CurrentUser и provider id
windows-dpapi-current-user-v1. Фиксированная optional entropy — не ключ/секрет.
Собственного crypto-addon или plaintext-ключа рядом с settings нет. Другая учётка,
служба или профиль не объявляются совместимыми по результатам работы текущего пользователя.

#### Scenario: Account or profile cannot decrypt

- **WHEN** DPAPI недоступен для сохранённого секрета в текущем контексте
- **THEN** приложение требует повторного ввода, а не сбрасывает защиту

### Requirement: Bounded private helper transport

DPAPI helper SHALL запускаться фиксированным PowerShell/script с argv-массивом,
shell:false и hidden window. Секрет/base64 передаются только stdin/stdout, не argv,
environment/logs/exception details/plaintext temp. IO/timeout ограничены; timeout
завершает только принадлежащий helper. Base64 — транспорт, не шифрование.

#### Scenario: Availability does not prove old secret access

- **WHEN** Protect несекретного probe успешен
- **THEN** availability считается проверенной, но старый ciphertext всё равно отдельно decrypt-проверяется

### Requirement: Copy-only legacy migration

Миграция SHALL копировать проверенные настройки в отдельный dataDirectory, не менять
источник и не выполнять in-place upgrade legacy. Совпадение/вложенность source/target,
links или внешняя правка при копировании отклоняются. Чужие settings/recovery backup/
process.json в назначении не перезаписываются; требуется поддержка hard links (проверено на NTFS).

#### Scenario: Source changes during publication

- **WHEN** исходные данные изменились при копировании
- **THEN** операция отклоняется, источник остаётся нетронутым и чужая запись не удаляется

### Requirement: Safe migration compatibility

Legacy electron-safe-storage SHALL распознаваться как маркер, не расшифровываться DPAPI.
В копии секрет удаляется и требуется новый пароль независимо от прежних флагов;
automation/launchAtLogin сбрасываются, язык/публичная конфигурация сохраняются.
Повторная завершённая миграция не заменяет новый пароль. Миры/архивы/process/logs/depot
не копируются, source нельзя подключить как writable installation/backup.

#### Scenario: Repeated migration after password replacement

- **WHEN** backend снова запущен с тем же migrateFrom после завершённой миграции
- **THEN** существующая копия и новый секрет не сбрасываются

### Requirement: Linux game secret uses a private persistent key

Linux runtime SHALL хранить игровой пароль в Settings v2 как ciphertext через отдельный provider; при первом сохранении backend атомарно создаёт отдельный key-файл в постоянном dataDirectory. Key-файл SHALL быть доступен только UID backend-контейнера. Windows DPAPI provider и ciphertext SHALL NOT меняться или автоматически мигрироваться.

#### Scenario: Linux key file is created on first secret use

- **WHEN** оператор впервые сохраняет игровой пароль в Linux runtime
- **THEN** backend создаёт ключ в постоянном dataDirectory с доступом только UID контейнера и сохраняет пароль как ciphertext

#### Scenario: Linux key file is missing or unreadable

- **WHEN** Linux runtime не может прочитать ключ для существующего ciphertext
- **THEN** секрет остаётся заблокированным и не сбрасывается в пустой пароль

#### Scenario: Windows ciphertext is opened by Linux runtime

- **WHEN** Linux runtime встречает Windows DPAPI ciphertext
- **THEN** он не пытается расшифровать или автоматически заменить его и требует явного ввода нового пароля

## References

- [Settings](../../../src/main/settings/index.ts), [repository](../../../src/main/settings/repository.ts),
  [migration](../../../src/main/settings/migration.ts), [configuration](../../../src/main/configuration/index.ts),
  [DPAPI adapter](../../../src/adapters/windows/secret-storage.ts).
- [Settings tests](../../../tests/settings-v2.test.ts), [migration tests](../../../tests/settings-migration.test.ts),
  [INI tests](../../../tests/configuration.test.ts), [DPAPI tests](../../../tests/dpapi.test.ts).
- [Microsoft/игровые источники](../../../docs/RESEARCH.md), [операторские инструкции](../../../docs/BACKEND.md),
  [вход панели](../administrator-auth/spec.md), [результаты и незакрытая приёмка](../../../docs/TESTING.md).
