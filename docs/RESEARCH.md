# Источники игровых фактов и платформенных ограничений

Первичная проверка — 2026-12-22; дополнения датированы в разделах.

## Проверенные первичные источники

- [Quickstart](https://github.com/DFJacob/AbioticFactorDedicatedServer/wiki/Guide-%E2%80%90-Quickstart)
- [Launch parameters](https://github.com/DFJacob/AbioticFactorDedicatedServer/wiki/Technical-%E2%80%90-Launch-Parameters)
- [Sandbox options](https://github.com/DFJacob/AbioticFactorDedicatedServer/wiki/Technical-%E2%80%90-Sandbox-Options)
- [Canonical INI](https://github.com/DFJacob/AbioticFactorDedicatedServer/blob/main/SandboxSettings.ini)
- [Migrating saves](https://github.com/DFJacob/AbioticFactorDedicatedServer/wiki/Guide-%E2%80%90-Migrating-Saves)

App ID **2857200**, `login anonymous`, `app_update 2857200 validate` подтверждены. Официальный архив: https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip (ссылка Quickstart).

EXE: `AbioticFactor/Binaries/Win64/AbioticFactorServer-Win64-Shipping.exe`, cwd — его директория, как в RunServer.bat. Поддерживаются `-log`, `-newconsole`, `-useperfthreads`, `-PORT=7777`, `-QueryPort=27015`, `-ServerPassword=`, `-SteamServerName=`, `-MaxServerPlayers=1..24`, `-WorldSaveName=` (Cascade по умолчанию). Более 6 игроков не рекомендовано разработчиком. `-LANOnly` использует дополнительно порт 14001. `-NOSTEAM` запрещён рекомендацией разработчика. Не используем противоречиво описанный async-loading флаг.

**Параметр `-newconsole`**: официальная wiki (Technical ‐ Launch Parameters) прямо указывает: `-log -newconsole` открывает сервер с видимым окном консоли; без них сервер запускается в фоне. В приложении `-newconsole` убран, оставлен только `-log` для записи логов в `Saved/Logs`.

Миры: `AbioticFactor/Saved/SaveGames/Server/Worlds/<WorldSaveName>/`.
Sandbox: файл `SandboxSettings.ini` в директории мира, секция `[SandboxSettings]`, boolean True/False. Диапазоны только из wiki; неизвестные ключи сохраняются.
Администраторы: `AbioticFactor/Saved/SaveGames/Server/Admin.ini`, секция `[Moderators]`, повторяющиеся `Moderator=<SteamID>`. Альтернатива — подтверждённый AdminPassword, не включён в текущую форму.
Консольные/Windows Gamepass сохранения не поддерживаются сервером; Steam сохранения совместимы.

## Ограничения подтверждения

- Официальной команды RCON/CLI save-and-exit в wiki нет. Ванильный Abiotic Factor не имеет подтверждённого RCON или консольных команд для сохранения. Подтверждённый способ сохранения — только `Force World Save` в игровой админ-панели (ESC → Player Management → Admin). Автосохранение примерно раз в 5 минут упоминается сторонним источником и первичными источниками не подтверждено. Не обещаем корректное сохранение при завершении; отдельное принудительное завершение с предупреждением.
- Формат банов не описан первичными источниками. Редактирование банов не реализуем.
- Steam QueryPort подтверждён, но наличие полных A2S_PLAYER данных не гарантируется. Положительный A2S_INFO ответ — подтверждение query-готовности, не доказательство возможности игрового подключения из интернета.
- `AbioticFactor/Saved/Logs` — стандартный путь Unreal, обнаруживается фактически; не считаем существование логов гарантированным.
- Точные минимальные RAM/место и список системных redistributable в wiki не приведены. Проверяем доступное место, отдельно описываем диагностику отсутствующих DLL. Ничего системного автоматически не устанавливаем.
- Valve developer wiki вернула anti-bot страницу. Синтаксис SteamCMD подтверждён первичным Quickstart; force_install_dir перед login соответствует известному интерфейсу SteamCMD.

## Поведение паузы пустого сервера

Пауза при отсутствии игроков — встроенное поведение игры (по обсуждениям сообщества и пересказу ответа разработчика). Настроек паузы в launch-параметрах и каноническом `SandboxSettings.ini` нет. Часть таймеров (портимость еды, рост растений) по отзывам может продолжать идти. Приложение на это влиять не может. Источник: обсуждения сообщества / пересказ ответа разработчика; не выдавать за гарантированное поведение.

## Исправление остановки и запуска — 2026-12-22

- [Microsoft: GenerateConsoleCtrlEvent](https://learn.microsoft.com/en-us/windows/console/generateconsolectrlevent)
  допускает только `CTRL_C_EVENT` (0) и `CTRL_BREAK_EVENT` (1). `CTRL_CLOSE_EVENT` (2)
  этим API отправить нельзя. Значение группы 0 означает **все процессы общей консоли**.
- Реализованной безопасной мягкой остановки нет. Используется объяснение ограничения
  и отдельное принудительное завершение с предупреждением.
- Реальный игровой сервер не запускался. Отсутствие окна, запись игровых логов и сохранение
  мира при завершении не проверены.

## UPnP IGD — 2026-12-23

- Используется [nat-upnp](https://github.com/indutny/node-nat-upnp) (`getMappings`, `portMapping`, `portUnmapping`, `externalIp`). Исходники установленной версии `node_modules/nat-upnp/lib/nat-upnp/client.js` подтверждают UDP-протокол, описание, TTL в секундах и признак `local` (совпадение адреса внутреннего хоста с обнаруженным адресом устройства). NAT-PMP библиотека не поддерживает; в интерфейсе его не обещаем.
- Пробрасываются только игровой `port` и `queryPort` из конфигурации Abiotic Factor (основание — подтверждённые launch-параметры выше); `LANOnly` не пробрасывается. Аренда ограничена 120 с, продление каждые 60 с при работе приложения, удаление — только после проверки принадлежности правила. При выходе приложения без остановки сервера аренда истекает без продления.
- Ответ UPnP подтверждает принятие правила роутером, но не входящее соединение через интернет, корректность Windows Firewall, публичность IPv4 или отсутствие CG-NAT. Реальный роутер/сервер не использовались; автоматические тесты работают с имитацией роутера.

## Linux SteamCMD Windows depot — 2026-12-29

- Valve SteamCMD documentation (Cross-Platform Installation) documents
  `+@sSteamCmdForcePlatformType windows` for downloading Windows depots from Linux:
  https://developer.valvesoftware.com/wiki/SteamCMD#Cross-Platform_Installation
- Проверка в одноразовом Ubuntu 24.04 x86_64 Docker container: официальный Linux SteamCMD
  (`steamcmd_linux.tar.gz`) с `+@sSteamCmdForcePlatformType windows`, anonymous login и
  `app_update 2857200 validate` завершился сообщением `Success! App '2857200' fully installed`;
  ожидаемый `AbioticFactorServer-Win64-Shipping.exe` найден, installation заняла около 3.1 GB.
  Использован только временный Docker volume. Этот результат подтверждает получение depot,
  но не запуск через Wine и не Query-readiness игры.

## Windows DPAPI — 2026-12-27

- Microsoft [.NET ProtectedData](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.protecteddata?view=windowsdesktop-9.0) описывает штатную Windows-only оболочку DPAPI в `System.Security.dll`.
- Microsoft [DataProtectionScope](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.dataprotectionscope?view=windowsdesktop-9.0) описывает `CurrentUser` и предупреждение о более широком доступе `LocalMachine`.
- GATE использует `ProtectedData` с `CurrentUser`, не собственную криптографию и не отдельный ключ рядом с settings. Это подтверждает выбранный API, но не совместимость с другой учётной записью, Windows-службой, переносом профиля или чистой Windows: они не испытывались. При недоступном секрете требуется повторный ввод пароля; это не утверждение об универсальной невозможности DPAPI.
- Реализация и границы совместимости: спецификация configuration-storage и `src/adapters/windows/secret-storage.ts`; [матрица приёмки](TESTING.md).
