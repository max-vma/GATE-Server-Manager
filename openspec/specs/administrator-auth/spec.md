# administrator-auth

## Purpose

Определяет единый парольный вход в веб-панель GATE для всех поставок: при первом
подключении пользователь создаёт пароль в браузере, затем входит с этим паролем.
Пароль панели не является паролем игры. Используются сессия, явный выход и опциональное
запоминание устройства. Создание пароля выполняется только через веб-интерфейс на Windows и Linux.

## Requirements

### Requirement: Explicit first administrator setup

Для нового администратора backend SHALL принимать пароль 12–256 символов, без логина.
Первое подключение SHALL показывать в браузере форму создания пароля. POST /api/auth/setup
принимает password и необязательный remember=false и не требует предварительных credentials. Первый посетитель,
успешно создавший пароль, становится администратором. Существующий администратор не
перезаписывается; повреждённый admin.json блокирует запуск, не сбрасывает доступ.

#### Scenario: Standalone first setup

- **WHEN** пользователь при первом подключении передаёт допустимый пароль в POST /api/auth/setup
- **THEN** администратор создаётся однократно и выдаётся обычная сессия

#### Scenario: Existing or damaged credentials

- **WHEN** администратор уже существует либо его сохранённая запись повреждена
- **THEN** повторный setup не заменяет пароль, автоматического сброса на admin/admin нет

### Requirement: Protected credential storage

Backend SHALL хранить в admin.json только version, случайную salt и scrypt-хеш,
не plaintext-пароль; создание не перезаписывает существующий файл. Пароль не
возвращается через HTTP и не попадает в URL/argv/environment/logs. Windows-каталог должен быть доступен доверенной
учётной записи: mode 0600 не является заменой ACL. Административная запись отделена
от DPAPI-секрета игры.

#### Scenario: Inspecting public state

- **WHEN** клиент получает auth status или snapshot
- **THEN** он не получает пароль, salt/hash admin или игровой ciphertext

### Requirement: Password login and attempt limits

GET /api/auth SHALL возвращать configured. POST /api/auth/login SHALL принимать
password и необязательный remember=false и проверять ранее созданный пароль. Setup/login делят
лимит 5 попыток в минуту, включая успешные, с одной проверкой одновременно; лимит не
обходится X-Forwarded-For и не создаёт неограниченную IP-таблицу. Host/Origin проверяются
по http-api.

#### Scenario: Exhausted login attempt budget

- **WHEN** исчерпан общий бюджет попыток
- **THEN** новые попытки ограничиваются независимо от forwarded IP

### Requirement: Short-lived sessions

Успешный вход/setup SHALL выдавать csrf, expires, instance и cookie gate_session:
HttpOnly, SameSite=Strict, Path=/, без Domain, срок 8 часов. В памяти
не более 32 сессий; restart отзывает их. GET /api/auth/session возвращает текущие
метаданные, а mutation и SSE всё равно проверяют сессию по http-api.

#### Scenario: Backend restart or session expiry

- **WHEN** backend перезапущен или срок сессии истёк и действительного remembered-device нет
- **THEN** прежняя сессия недействительна, требуется новый вход

### Requirement: Optional remembered device

Только при remember:true backend SHALL выдавать случайный 256-bit gate_remember bearer:
HttpOnly/SameSite=Strict/Path=/, без Domain, Max-Age=2592000 (30 дней). На диске
remembered-devices хранится лишь SHA-256-хеш и metadata: срок, origin, admin identity.
Максимум 32 устройства; срок фиксирован и не продлевается восстановлением сессии.

#### Scenario: Restoring a remembered session

- **WHEN** сессии нет, но remembered-device действителен
- **THEN** GET /api/auth/session создаёт новую сессию с новым CSRF и текущим instance;
  старые mutation не повторяются

#### Scenario: Invalid or incompatible device record

- **WHEN** запись повреждена, неизвестна, просрочена или связана с другим origin/admin
- **THEN** доступ не выдаётся и неизвестная запись не перезаписывается автоматически

### Requirement: Explicit session logout

POST /api/auth/logout SHALL требовать session/CSRF и отзывать текущую сессию, запомненное
устройство этого браузера, его cookies и связанные с устройством сессии/потоки.
Другие устройства не отключаются. Вход без remember отзывает прежний device-cookie
этого браузера. Remembered cookie сам по себе не даёт доступа к API/SSE/files.
Пароль и credentials SHALL NOT сохраняться в localStorage.

#### Scenario: Logout in one of several tabs

- **WHEN** пользователь выходит в одной вкладке
- **THEN** вкладки/потоки, использующие ту же сессию или запомненное устройство, теряют авторизацию

#### Scenario: Another browser remains signed in

- **WHEN** пользователь выходит с одного устройства
- **THEN** отдельная действительная сессия другого браузера не отзывается автоматически

## References

- [Auth routes](../../../src/backend/http/auth-routes.ts), [AuthStore](../../../src/backend/http/auth-store.ts).
- [HTTP tests](../../../tests/http-api.test.ts), [browser tests](../../../tests/browser/app.spec.ts).
- [Remembered devices](../../../src/backend/http/remembered-devices.ts), [device tests](../../../tests/remembered-devices.test.ts).
- [HTTP](../http-api/spec.md), [секрет игры](../configuration-storage/spec.md),
  [ручная приёмка и результаты](../../../docs/TESTING.md).
