# Исследование — 2026-12-22

## Проверенные первичные источники

- [Quickstart](https://github.com/DFJacob/AbioticFactorDedicatedServer/wiki/Guide-%E2%80%90-Quickstart)
- [Launch parameters](https://github.com/DFJacob/AbioticFactorDedicatedServer/wiki/Technical-%E2%80%90-Launch-Parameters)
- [Sandbox options](https://github.com/DFJacob/AbioticFactorDedicatedServer/wiki/Technical-%E2%80%90-Sandbox-Options)
- [Canonical INI](https://github.com/DFJacob/AbioticFactorDedicatedServer/blob/main/SandboxSettings.ini)
- [Migrating saves](https://github.com/DFJacob/AbioticFactorDedicatedServer/wiki/Guide-%E2%80%90-Migrating-Saves)

App ID **2857200**, `login anonymous`, `app_update 2857200 validate` подтверждены. Официальный архив: https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip (ссылка Quickstart).

EXE: `AbioticFactor/Binaries/Win64/AbioticFactorServer-Win64-Shipping.exe`, cwd — его директория, как в RunServer.bat. Поддерживаются `-log`, `-newconsole`, `-useperfthreads`, `-PORT=7777`, `-QueryPort=27015`, `-ServerPassword=`, `-SteamServerName=`, `-MaxServerPlayers=1..24`, `-WorldSaveName=` (Cascade по умолчанию). Более 6 игроков не рекомендовано разработчиком. `-LANOnly` использует дополнительно порт 14001. `-NOSTEAM` запрещён рекомендацией разработчика. Не используем противоречиво описанный async-loading флаг.

Миры: `AbioticFactor/Saved/SaveGames/Server/Worlds/<WorldSaveName>/`.
Sandbox: файл `SandboxSettings.ini` в директории мира, секция `[SandboxSettings]`, boolean True/False. Диапазоны только из wiki; неизвестные ключи сохраняются.
Администраторы: `AbioticFactor/Saved/SaveGames/Server/Admin.ini`, секция `[Moderators]`, повторяющиеся `Moderator=<SteamID>`. Альтернатива — подтверждённый AdminPassword, не включён в текущую форму.
Консольные/Windows Gamepass сохранения не поддерживаются сервером; Steam сохранения совместимы.

## Ограничения подтверждения

- Официальной команды RCON/CLI save-and-exit в wiki нет. Сторонние источники противоречат друг другу относительно Ctrl+C и сохранения. Не обещаем корректное сохранение при завершении; отдельное принудительное завершение с предупреждением.
- Формат банов не описан первичными источниками. Редактирование банов не реализуем.
- Steam QueryPort подтверждён, но наличие полных A2S_PLAYER данных не гарантируется. Положительный A2S_INFO ответ — подтверждение query-готовности, не доказательство возможности игрового подключения из интернета.
- `AbioticFactor/Saved/Logs` — стандартный путь Unreal, обнаруживается фактически; не считаем существование логов гарантированным.
- Точные минимальные RAM/место и список системных redistributable в wiki не приведены. Проверяем доступное место, отдельно описываем диагностику отсутствующих DLL. Ничего системного автоматически не устанавливаем.
- Valve developer wiki вернула anti-bot страницу. Синтаксис SteamCMD подтверждён первичным Quickstart; force_install_dir перед login соответствует известному интерфейсу SteamCMD.

## Инструменты

Node 24.21.0, Windows x64. pnpm отсутствовал в PATH — используем `npx pnpm@12.30.1`, локальная конфигурация закрепляет версию.
Electron 45.8.2, electron-vite 6.0.0, Vite 8.4.5: версии и peer dependencies проверены через npm registry. TypeScript выбирается в диапазоне <6.1, поддерживаемом typescript-eslint.
[electron-vite](https://electron-vite.org/guide/) (web-страница ещё описывает v5), [Electron security](https://github.com/electron/electron/blob/main/docs/tutorial/security.md), [electron-builder NSIS](https://www.electron.build/nsis).
