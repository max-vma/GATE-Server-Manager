# administrator-auth

## Purpose

Описывает существующий вход единственного администратора веб-панели GATE. Пароль панели
не является паролем игры, а native/token setup и запоминание устройства не заменяют
защиту HTTP. Изменяемый логин, смена административного пароля и admin/admin не реализованы.

## Requirements

### Requirement: Explicit first administrator setup

Для нового администратора backend SHALL принимать пароль 12–256 символов, без логина.
Standalone/remote setup требует локальный случайный admin-setup-token; до настройки
он меняется при restart и не передаётся в URL/argv. Существующий администратор не
перезаписывается; повреждённый admin.json блокирует запуск, не сбрасывает доступ.

#### Scenario: Standalone first setup

- **WHEN** оператор передаёт правильный token и допустимый пароль в POST /api/auth/setup
- **THEN** администратор создаётся однократно, setup-token удаляется и выдаётся сессия

#### Scenario: Existing or damaged credentials

- **WHEN** администратор уже существует либо его сохранённая запись повреждена
- **THEN** повторный setup не заменяет пароль, автоматического сброса на admin/admin нет

### Requirement: Private native setup

Portable SHALL принимать первый пароль из локального окна только через аутентифицированный
launcher stdin-канал после initialize/ready с правильным token. Это разрешено только для
loopback без allowRemote/publicOrigin. Пароль/token не идут в browser/URL/argv/environment/
logs/temp file. Autostart не открывает форму сам; отмена не создаёт администратора.

#### Scenario: Cancelled native password dialog

- **WHEN** пользователь отменяет локальную форму
- **THEN** admin не создаётся, существующие credentials не меняются

#### Scenario: Remote configuration requests native bypass

- **WHEN** native setup запрошен вне разрешённого loopback-режима
- **THEN** backend не разрешает обход HTTP setup-token через launcher

### Requirement: Protected credential storage

Backend SHALL хранить в admin.json только version, случайную salt и scrypt-хеш,
не plaintext-пароль; создание не перезаписывает существующий файл. Пароль/token не
выдаются через HTTP или диагностику. Windows-каталог должен быть доступен доверенной
учётной записи: mode 0600 не является заменой ACL. Административная запись отделена
от DPAPI-секрета игры.

#### Scenario: Inspecting public state

- **WHEN** клиент получает auth status или snapshot
- **THEN** он не получает пароль, salt/hash admin или игровой ciphertext

### Requirement: Password login and attempt limits

GET /api/auth SHALL возвращать configured. POST /api/auth/login принимает password
и необязательный remember=false. Setup дополнительно требует token. Setup/login делят
лимит 5 попыток в минуту, включая успешные, с одной проверкой одновременно; лимит не
обходится X-Forwarded-For и не создаёт неограниченную IP-таблицу. Host/Origin проверяются
по http-api.

#### Scenario: Exhausted login attempt budget

- **WHEN** исчерпан общий бюджет попыток
- **THEN** новые попытки ограничиваются независимо от forwarded IP

### Requirement: Short-lived sessions

Успешный вход/setup SHALL выдавать csrf, expires, instance и cookie gate_session:
HttpOnly, SameSite=Strict, Path=/, без Domain, срок 8 часов, Secure при HTTPS. В памяти
не более 32 сессий; restart отзывает их. GET /api/auth/session возвращает текущие
метаданные, а mutation и SSE всё равно проверяют сессию по http-api.

#### Scenario: Backend restart without remembered login

- **WHEN** backend перезапущен и действительного remembered-device нет
- **THEN** прежняя сессия недействительна, требуется новый вход

### Requirement: Optional remembered device

Только при remember:true backend SHALL выдавать случайный 256-bit gate_remember bearer:
HttpOnly/SameSite=Strict/Path=/, Secure при HTTPS, Max-Age=2592000 (30 дней). На диске
remembered-devices хранится лишь SHA-256-хеш и metadata: срок, origin, admin identity.
Максимум 32 устройства; срок фиксирован и не продлевается восстановлением сессии.

#### Scenario: Restoring a remembered session

- **WHEN** сессии нет, но remembered-device действителен
- **THEN** GET /api/auth/session создаёт новую сессию с новым CSRF и текущим instance;
  старые mutation не повторяются

#### Scenario: Invalid or incompatible device record

- **WHEN** запись повреждена, неизвестна, просрочена или связана с другим origin/admin
- **THEN** доступ не выдаётся и неизвестная запись не перезаписывается автоматически

### Requirement: Explicit device revocation

POST /api/auth/logout SHALL требовать session/CSRF и отзывать устройство данного
браузера, его cookie и связанные активные сессии/потоки; другие устройства не отключаются.
Вход без remember отзывает прежний device-cookie этого браузера. Remembered cookie сам
по себе не даёт доступа к API/SSE/files. Пароли и tokens не сохраняются в localStorage.

#### Scenario: Logout in one of several tabs

- **WHEN** пользователь выходит в одной вкладке
- **THEN** связанные с этим устройством вкладки/потоки теряют авторизацию

#### Scenario: Another browser remains remembered

- **WHEN** пользователь выходит с одного устройства
- **THEN** отдельный запомненный браузер не отзывается автоматически

## References

- [Auth routes](../../../src/backend/http/auth-routes.ts), [AuthStore](../../../src/backend/http/auth-store.ts),
  [native setup](../../../src/backend/http/native-admin.ts), [remembered devices](../../../src/backend/http/remembered-devices.ts).
- [HTTP tests](../../../tests/http-api.test.ts), [native tests](../../../tests/native-admin.test.ts),
  [device tests](../../../tests/remembered-devices.test.ts), [browser tests](../../../tests/browser/app.spec.ts).
- [HTTP](../http-api/spec.md), [секрет игры](../configuration-storage/spec.md),
  [ручная приёмка и результаты](../../../docs/TESTING.md).
