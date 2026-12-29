# Tasks

## 1. Linux runtime foundations

- [x] 1.1 Добавить явный platform selector и Linux-корректное сравнение путей без изменения Windows semantics; проверить `pnpm typecheck` и platform/path unit tests.
- [x] 1.2 Реализовать Linux-exclusive guard для канонического локального dataDirectory; проверить конкуренцию двух backend instances и cleanup при ошибке через временные тестовые каталоги.
- [x] 1.3 Добавить Linux process/runtime unit tests и обновить backend developer docs; проверить `pnpm test`.

## 2. Linux secret provider

- [ ] 2.1 Реализовать отдельный Linux provider для Settings v2 с атомарным key-файлом, проверкой владельца/типа и правами `0600`; проверить создание, decrypt, locked-state и отказ при небезопасном key-файле.
- [x] 2.2 Добавить тесты совместимости provider envelopes и гарантии, что Linux не пытается открыть/переписать Windows DPAPI ciphertext; проверить `pnpm test` и отсутствие plaintext в serialization/logs.
- [x] 2.3 Документировать ввод пароля через UI, границы доверия host root/Docker admin и backup/restore пары settings+key; проверить инструкции на соответствие реальному layout.

## 3. SteamCMD installation on Linux

- [x] 3.1 Проверить официальную SteamCMD cross-platform команду для Windows depot App ID 2857200 и выполнить ограниченный WSL proof-of-concept во временном каталоге; полный UI install flow проверить в задаче 4.4.
- [x] 3.2 Реализовать Linux installation adapter с ограничением загрузки/staging, отменой и проверкой exit status плюс ожидаемого Windows EXE; проверить unit tests на success, failure, cancellation и unknown files.
- [x] 3.3 Обновить install tests и docs с фактическими Linux-командами/ошибками; проверить `pnpm test` и не затрагивать пользовательские каталоги.

## 4. Wine lifecycle and Docker Compose delivery

- [x] 4.1 Подключить Linux process/secret/data adapters в backend startup и реализовать Wine process driver с безопасной проверкой identity; проверить Linux startup и unit tests на PID reuse, wrapper-only и terminate ownership.
- [x] 4.2 Добавить Dockerfile и LAN HTTP Compose-конфигурацию для Linux x86_64: non-root runtime, отдельные persistent data/game/backups volumes, предупреждение о незашифрованной панели, явные UDP mappings, прямой Node entry point и stop grace period; проверить Compose config и clean image build без game depot.
- [ ] 4.3 Добавить документацию deployment/update/rollback, резервного копирования всех трёх volumes, LAN HTTP warning, host/router port forwarding и ограничений Wine; проверить команды из инструкции на тестовой Compose-конфигурации.
- [ ] 4.4 В WSL и на временных данных выполнить интеграционный smoke-test: Compose startup поднимает только панель; затем через UI выполнить SteamCMD installation, Wine launch, Query readiness и shutdown; не публиковать игровые порты в интернет и зафиксировать реальные результаты.
- [ ] 4.5 Выполнить `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, а также Linux Docker/WSL checks; записать реальные результаты отдельно для каждого окружения и убедиться, что Windows portable tests/build остаются без регрессии.
