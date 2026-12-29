# Linux / Docker Compose

Linux/Docker — отдельная поставка GATE для Linux x86_64. Windows portable продолжает
использовать свои адаптеры и инструкции. Образ содержит GATE и Wine, но **не** игровой depot;
SteamCMD скачивается при первом явном действии установки из UI. `docker compose up` запускает
только панель, не устанавливая и не запуская игру.

## Быстрый запуск на Linux-хосте

Нужны Docker Engine и Docker Compose plugin. Запуск обычный:

```sh
docker compose up -d --build
```

Панель будет доступна на этом компьютере по `http://localhost:3210`, а с других устройств —
по `http://<LAN-IP-компьютера>:3210`. LAN-IP заранее указывать не нужно: backend проверяет
Host и Origin для localhost и частных LAN IPv4 адресов. TCP `3210` привязан ко всем интерфейсам
хоста; разреши его в firewall только для доверенной локальной сети. Игровые UDP-порты `7777` и
Query `27015` публикуются отдельно; это не настраивает router forwarding.

В Compose зафиксированы обычные порты `3210/tcp`, `7777/udp` и `27015/udp`; обычно их не
нужно задавать переменными. Чтобы при локальном тесте не публиковать игровые UDP-порты на
LAN-интерфейсы, можно выполнить:

```sh
GAME_BIND_ADDRESS=127.0.0.1 docker compose up -d
```

У Compose зафиксировано имя проекта `gateservermanager`, поэтому обычные команды `ps`,
`stop` и `down` будут обращаться к тому же экземпляру из любого каталога.

Постоянные named volumes раздельные: `gate_data` (настройки, логи, ключ секрета), `gate_game`
(игра, Wine prefix и скачанный Linux SteamCMD), `gate_backups` (архивы миров). Не запускайте
`docker compose down -v`: `-v` удаляет volumes.

HTTP не шифрует пароль панели и сессии. UI показывает заметное предупреждение; используй
панель только в доверенной LAN и не пробрасывай TCP `3210` на роутере в интернет. Авторизация,
точная Host/Origin-проверка, CSRF и CSP остаются включёнными. Первый посетитель панели до
создания администратора может первым задать пароль — выполняй первоначальную настройку в
доверенной сети. Proxy, сертификаты и WAN-доступ панели этой поставкой не поддерживаются.

## Установка, остановка и резервные копии

Войдите в GATE и используйте штатный шаг установки сервера. Он скачивает Linux SteamCMD,
затем Windows depot App ID `2857200` с `@sSteamCmdForcePlatformType windows`, проверяет ответ
SteamCMD и ожидаемый EXE. Процесс установки можно отменить в UI; SteamCMD/depot не загружаются
при обычном запуске панели.

Остановите GATE штатно перед консистентной резервной копией. SIGTERM и 90-секундный grace
period дают backend возможность выполнить drain, но **не гарантируют сохранение мира или
безопасное завершение игры**. Для восстановления игрового пароля нужны одновременно
`settings.json` и `.gate-secret-key` из data volume. Root и Docker administrator на хосте
входят в границу доверия и могут читать volumes.

Чтобы сохранить volumes при обновлении:

```sh
docker compose stop
docker compose build
docker compose up -d
```

Имя проекта `gateservermanager` сохраняет стабильные имена volumes. После
остановки создайте архив всех named volumes (команда рассчитана на Linux shell в каталоге
проекта):

```sh
mkdir -p backups
docker run --rm \
  -v gateservermanager_gate_data:/data:ro \
  -v gateservermanager_gate_game:/game:ro \
  -v gateservermanager_gate_backups:/backups:ro \
  -v "$PWD/backups:/archive" \
  alpine:3.22 \
  sh -c 'tar -czf "/archive/gate-volumes-$(date +%Y%m%d-%H%M%S).tar.gz" -C / data game backups'
```

Восстановление разрушительно для этих volumes. Остановите Compose, выберите проверенный
архив и извлеките его в те же volumes:

```sh
docker compose stop
docker run --rm \
  -v gateservermanager_gate_data:/data \
  -v gateservermanager_gate_game:/game \
  -v gateservermanager_gate_backups:/backups \
  -v "$PWD/backups:/archive:ro" \
  alpine:3.22 \
  tar -xzf /archive/gate-volumes-YYYYMMDD-HHMMSS.tar.gz -C /
docker compose up -d
```

Не извлекайте недоверенные архивы.

Перед заменой образа сохраните предыдущий тег (`docker image tag gate-server-manager:local
gate-server-manager:rollback`) и сделайте backup всех трёх volumes. Для rollback остановите
Compose и запустите сохранённый образ с теми же volumes; не удаляйте volumes. Backup архива
миров не заменяет backup пары settings+key.

Внутри LAN откройте только нужные UDP-порты на host firewall. Для WAN-доступа дополнительно
настройте router и проверьте CG-NAT; публикация Docker mapping не означает, что сервер
доступен из интернета. UPnP внутри Docker не заменяет явный host/router forwarding.

## Ограничения проверки

SteamCMD cross-platform Windows depot был проверен отдельно в Linux x86_64 на временном
volume. Это **не** подтверждает запуск игры через Wine. До успешного smoke-test с Query
readiness совместимость реального Abiotic Factor Dedicated Server с данной версией Wine
остаётся неподтверждённой. Не считайте появление процесса доказательством готовности сервера.
