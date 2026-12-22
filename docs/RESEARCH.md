# Исследование — 2026-12-22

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
- Ранее добавленная ветка `close` содержала C#-приведение `(uint)$TargetId` в PowerShell,
  из-за чего парсер Windows PowerShell 5.1 отклонял весь файл даже при `-Action inspect`.
  Ветка удалена целиком: исправление одного приведения не сделало бы сигнал рабочим.
- Прежнее утверждение о реализованной мягкой остановке ошибочно. Используется fallback:
  объяснение ограничения и отдельное принудительное завершение с предупреждением.
- Обнаружены два набора модулей. `Application` использует `src/main/process-driver`,
  `src/main/server` и `src/main/abiotic`; прежние изменения скрытия окна затрагивали только
  старые `services`/`games`. Теперь параметры скрытия исправлены и в активных модулях.
- Реальный игровой сервер не запускался. Отсутствие окна, запись игровых логов и сохранение
  мира при завершении не проверены.

## Версии инструментов

Node 24.21.0, Windows x64. pnpm отсутствовал в PATH — используем `npx pnpm@12.30.1`, локальная конфигурация закрепляет версию.
Electron 45.8.2, electron-vite 6.0.0, Vite 8.4.5: версии и peer dependencies проверены через npm registry. TypeScript выбирается в диапазоне <6.1, поддерживаемом typescript-eslint.
[electron-vite](https://electron-vite.org/guide/) (web-страница ещё описывает v5), [Electron security](https://github.com/electron/electron/blob/main/docs/tutorial/security.md), [electron-builder NSIS](https://www.electron.build/nsis).

## UPnP IGD — 2026-12-23

- Используется [nat-upnp](https://github.com/indutny/node-nat-upnp) (`getMappings`, `portMapping`, `portUnmapping`, `externalIp`). Исходники установленной версии `node_modules/nat-upnp/lib/nat-upnp/client.js` подтверждают UDP-протокол, описание, TTL в секундах и признак `local` (совпадение адреса внутреннего хоста с обнаруженным адресом устройства). NAT-PMP библиотека не поддерживает; в интерфейсе его не обещаем.
- Пробрасываются только игровой `port` и `queryPort` из конфигурации Abiotic Factor (основание — подтверждённые launch-параметры выше); `LANOnly` не пробрасывается. Аренда ограничена 120 с, продление каждые 60 с при работе приложения, удаление — только после проверки принадлежности правила. При выходе приложения без остановки сервера аренда истекает без продления.
- Ответ UPnP подтверждает принятие правила роутером, но не входящее соединение через интернет, корректность Windows Firewall, публичность IPv4 или отсутствие CG-NAT. Реальный роутер/сервер не использовались; автоматические тесты работают с имитацией роутера.
