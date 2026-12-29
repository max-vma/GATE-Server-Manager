# linux-docker-deployment Specification

## Purpose

Определяет отдельную Docker Compose-поставку GATE для Linux-хостов, включая доступ к панели, постоянство пользовательских данных и сетевую публикацию игровых портов.

## Requirements

### Requirement: Linux Docker deployment is separate from Windows portable

Проект SHALL предоставлять отдельную Docker Compose-поставку для Linux, не изменяя целевой runtime и способ поставки Windows portable.

#### Scenario: Windows portable remains available

- **WHEN** собирается Linux Docker-поставка
- **THEN** существующая Windows portable-сборка сохраняет свой способ запуска и Windows-зависимости

### Requirement: Persistent manager and game data

Docker Compose-поставка SHALL сохранять настройки, установленные игровые файлы, игровые сохранения и backup-архивы в постоянных томах между пересозданиями и обновлениями контейнера. Data, game installation и backups SHALL иметь отдельные тома.

#### Scenario: Container is recreated

- **WHEN** контейнер удалён и создан повторно с той же конфигурацией Compose
- **THEN** backend находит прежние настройки, установку игры, сохранённые миры и backup-архивы в соответствующих постоянных томах

### Requirement: Explicit network configuration

Поставка SHALL предоставлять панель только по HTTP в LAN. Оператор SHALL запускать её обычной командой `docker compose up`; заранее знать LAN IPv4 SHALL NOT требоваться. Backend SHALL принимать localhost и частные LAN IPv4 адреса, проверяя совпадение Host/Origin и настроенный порт. UI и документация SHALL предупреждать, что пароли и сессии не шифруются. Авторизация паролем, CSRF и CSP SHALL оставаться включёнными. Первый посетитель до создания администратора может первым задать пароль; инструкция SHALL требовать выполнять настройку в доверенной LAN. WAN, HTTPS и reverse-proxy варианты панели не входят в эту поставку. Игровые UDP-порты публикуются отдельно и настраиваются явно.

#### Scenario: Operator runs the LAN HTTP deployment

- **WHEN** оператор запускает Compose без предварительного задания LAN origin
- **THEN** Compose публикует HTTP-панель в LAN, UI предупреждает о незашифрованном трафике, а парольная авторизация/CSRF/Host-Origin/CSP проверки остаются активны

#### Scenario: First administrator setup

- **WHEN** первый посетитель открывает панель до создания администратора
- **THEN** он задаёт пароль в браузере по единому сценарию administrator-auth и получает обычную сессию; первичную настройку выполняют в доверенной LAN

#### Scenario: Operator configures game ports

- **WHEN** оператор задаёт игровые и Query UDP-порты в Compose-конфигурации
- **THEN** контейнер публикует соответствующие UDP-порты, а остальные порты не открываются автоматически

### Requirement: Container shutdown is bounded and does not imply game save

Контейнер SHALL передавать backend сигнал штатного завершения и предоставлять ему настроенное время для drain; завершение контейнера SHALL NOT обещать сохранение мира или безопасное завершение игры.

#### Scenario: Container receives a stop signal

- **WHEN** оператор останавливает контейнер
- **THEN** backend начинает штатный drain, а UI и документация не заявляют, что игра сохранила мир

### Requirement: Runtime image does not bundle game depot

Сборка Docker-образа SHALL NOT загружать или включать игровой depot; его установка выполняется только после явного действия оператора из панели.

#### Scenario: Image is built without game installation

- **WHEN** создаётся Docker-образ
- **THEN** игровой depot не загружается и запуск сервера не выполняется

#### Scenario: Fresh Compose deployment starts only the panel

- **WHEN** оператор запускает Compose на пустых постоянных томах
- **THEN** запускается панель, а SteamCMD, depot и игровой процесс не загружаются до явного действия оператора в UI
