# Windows SecretStorage

## Поддерживаемый API и границы

Node backend использует штатный `System.Security.Cryptography.ProtectedData` из
System.Security.dll Windows PowerShell/.NET Framework с `DataProtectionScope.CurrentUser`.
Стороннего crypto-addon, собственной криптографии или отдельного ключа рядом с settings.json нет.
Подтверждена работа под текущей учётной записью на этой Windows-машине; другая учётная
запись, Windows-служба, перенос профиля и чистая Windows не испытывались.

Источники Microsoft, прочитаны 2026-12-27:

- [ProtectedData: штатная оболочка Windows DPAPI, Windows-only, доступность System.Security.dll](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.protecteddata?view=windowsdesktop-9.0).
- [DataProtectionScope: CurrentUser и предупреждение о LocalMachine](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.dataprotectionscope?view=windowsdesktop-9.0).

Это интеграция с готовым системным API, не новый алгоритм шифрования. CurrentUser требует
доступного профиля/ключей соответствующего пользователя. Запуск от другой учётной записи
или службы не объявляется совместимым; при ошибке нужно повторно ввести пароль.

## Реализация

- `src/adapters/windows/secret-storage.ts`: id `windows-dpapi-current-user-v1`.
- `resources/secret-storage.ps1`: Protect/Unprotect с CurrentUser и фиксированной
  application-specific optional entropy; это не ключ шифрования и не секрет.
- `dpapi-process.ts`: фиксированный PowerShell/script, argv-массив, shell:false, hidden window.
  Секрет/base64 идут только по stdin/stdout дочернего helper, не в argv, environment,
  журнал, exception details или промежуточный plaintext-файл. Base64 — транспорт, не шифрование.
- Ограничения размера ввода/вывода и timeout; ошибочный/недоступный helper даёт типизированную
  общую ошибку без содержимого. При timeout завершается только принадлежащий PowerShell child.
- availability проверяется Protect тестового несекретного значения; готовность helper не
  доказывает доступность конкретного старого секрета. Decrypt проверяется отдельно при load.

`secret-storage.ps1` и `process.ps1` копируются `pnpm build:backend` в
`out/backend/resources/`. Tests сравнивают bytes ресурсов и запускают built Node entry
с этими копиями; DPAPI отдельно проверяется из ресурса в каталоге с пробелами/кириллицей.
Существующее Electron extraResources также включает resources, но полный portable/installer
в этом этапе не собирался и не выдаётся за проверенный релиз.

## Формат и совместимость

В settings v2 секрет — `{ provider, ciphertext }`, рядом хранится passwordRequired.
config.password в сериализованном документе может быть только пустым. Расшифрованный пароль
находится в памяти сервиса. Несовпадение provider, ошибка decrypt или пустой результат
оставляют SECRET_LOCKED; недоступный секрет не заменяется пустым паролем.

Electron host временно сохраняет provider `electron-safe-storage` для чтения собственных
legacy-данных. Новая реализация не пытается расшифровать этот blob как DPAPI.
Миграция копированием удаляет старый секрет и требует повторного ввода независимо от
старых признаков его наличия. Это сознательный безопасный путь совместимости первой версии.

Для будущего Linux сохраняется тот же интерфейс SecretStorage с отдельным provider id.
Ключ должен приходить извне из защищённого файла/секрета; поля для plaintext-ключа в
settings v2 нет. Linux-провайдер, генерация ключей и размещение ключа рядом с ciphertext
по умолчанию в этом этапе не реализованы и не включены.
