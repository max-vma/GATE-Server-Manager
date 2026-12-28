# Tasks

## 1. Зафиксировать исходную базу и покрытие переноса

- [ ] 1.1 Сверить текущий commit/status с исследованным b240b8d, существующими документами и контрактами; проверить, что новое поведение не появилось после предложения, а чужие изменения учтены без перезаписи. Проверка: записать актуальную исходную ревизию и существенные расхождения в Context раздела design.md.
- [ ] 1.2 Дополнить design.md аудитом разделов семи удаляемых документов: исходный раздел → новое место → текущий контракт / будущее решение / ограничение / свидетельство / исторический шум. Проверка: каждому уникальному требованию, числовому лимиту, источнику, условию совместимости и открытому испытанию назначено место; неопределённость блокирует удаление исходника.

## 2. Перенести runtime, транспорт и вход администратора

- [ ] 2.1 Создать основной openspec/specs/backend-runtime/spec.md по карте design.md с Purpose/Requirements, сценариями lock/guard/drain и независимости игрового процесса; проверить `openspec validate backend-runtime --type spec --strict` и ссылки на executor/runtime и соответствующие тесты.
- [ ] 2.2 Создать openspec/specs/http-api/spec.md: allowlist, origin/session/CSRF/instance, операции, dedup/no-replay, SSE и uploads/downloads; перенести точные лимиты и семантику отказа из HTTP_API. Проверка: strict validation этого spec, сверка с web-contracts/http и аудит покрытия лимитов/граничных сценариев.
- [ ] 2.3 Создать openspec/specs/administrator-auth/spec.md для текущего password-only setup/login/logout/remembered-device, отделив пароль панели от игрового; проверить strict validation, сценарии отказа/отзыва/несброса credentials и ссылки на auth/native-admin/remembered-devices tests. Убедиться, что admin/admin и смена credentials не описаны как реализованные.
- [ ] 2.4 Проверить границы первых трёх specs: общий транспорт принадлежит http-api, credentials — administrator-auth, executor/guard/drain — backend-runtime. Проверка: каждый общий контракт имеет одного владельца, остальные разделы ссылаются на него; сверить строки аудита переноса этой группы.

## 3. Перенести установку, процессы и данные

- [ ] 3.1 Создать openspec/specs/server-installation/spec.md с автоматическими и сохранёнными путями, legacy fallback, явной установкой, прогрессом, отменой/retry и отказом неизвестным файлам/ссылкам. Проверка: strict validation, сверка managed-directories/installation-target/steamcmd и сценариев managed-directories/browser installation tests без загрузки игры.
- [ ] 3.2 Создать openspec/specs/server-lifecycle/spec.md: Query-readiness, проверка идентичности, recovery без старой readiness, внешний процесс, restart/backoff и подтверждённый force-stop. Проверка: strict validation, ссылки на process/monitoring/restart-scheduler/windows-process/browser-actions tests, отсутствие обещаний безопасного сохранения при остановке/выходе.
- [ ] 3.3 Создать openspec/specs/configuration-storage/spec.md: Settings v2, ревизии, atomic/backup/future-format, сохранение INI, SECRET_LOCKED/DPAPI и copy-only migration. Проверка: strict validation, условия совместимости сохранены, ссылки на settings/configuration/adapters и существующие профильные тесты валидны.
- [ ] 3.4 Создать openspec/specs/worlds-backups/spec.md: stopped-only операции, предварительная копия, безопасный ZIP/CRC/links и staging restore. Проверка: strict validation и сверка с worlds/backups/infra/storage tests; открытые вопросы retention/ZIP coverage не выданы за доказанный дефект или исчерпывающую приёмку.
- [ ] 3.5 Закрыть строки аудита этой группы и проверить разделение ответственности worlds-backups/configuration-storage/http-api; проверка: правила архивов/данных не дублируются в транспортной спецификации, а новый формат данных или изменение кода не потребовались.

## 4. Перенести браузер, portable и сеть

- [ ] 4.1 Создать openspec/specs/browser-client/spec.md: reconnect/no-replay, dirty drafts/повторный вход, confirmations, загрузка байтов вместо путей; проверить strict validation и ссылки на client/hooks/stores и Browser E2E, включая отсутствие гарантии сохранения черновика после закрытия вкладки.
- [ ] 4.2 Создать openspec/specs/windows-portable/spec.md: комплектность, bundled Node, private handshake/health instance, single instance/tray/autostart, перенос и ограничения DPAPI/upgrade/rollback; проверить strict validation, соответствие launcher/build scripts и наличие ссылок на native/entry/portable tests без заявления о clean-Windows приёмке.
- [ ] 4.3 Создать openspec/specs/network-integration/spec.md: UDP conflicts, Query, ограничения A2S_PLAYER и принадлежащие приложению UPnP-аренды; проверить strict validation, перенос TTL/renewal и сверку с network/upnp tests и датированными источниками RESEARCH. Не заявлять подтверждение WAN/Firewall/CG-NAT или NAT-PMP.
- [ ] 4.4 Проверить десять основных specs через `openspec list --specs --json` и `openspec validate --specs --strict`; сверить покрытие всех текущих областей и локальных ссылок, закрыть соответствующие строки аудита design.md.

## 5. Сохранить будущие решения, источники и реальные свидетельства

- [ ] 5.1 Создать openspec/README.md с навигацией по десяти specs и очередью решений из ROADMAP/WEB_MIGRATION_PLAN/CONTEXT: credentials/admin-admin, Linux/Wine/Docker с исходными ограничениями/условиями начала, технический долг и внеобъёмные направления. Проверка: очередь не выдаёт намерения за текущие требования, не создаёт несогласованных proposals и сохраняет каждый открытый пункт исходников.
- [ ] 5.2 Сохранить в docs/TESTING.md датированные результаты, команды, границы mocks, checked ZIP и незакрытую матрицу ручной/реальной приёмки; проверить отсутствие ложного нового прогона, перенесённых «готово» и автоматического закрытия этапов 7/8. Исторические числа тестов не размножать в specs/индексе.
- [ ] 5.3 Перенести в docs/RESEARCH.md Microsoft-источники и дату из WINDOWS_SECRETS, сохранить первичные/сторонние источники и оговорки KNOWN_LIMITATIONS; проверка: происхождение каждого уникального внешнего факта из аудита сохранено, отсутствие подтверждения не превратилось в универсальное утверждение о невозможности.
- [ ] 5.4 Проверить ссылки specs/индекса на источники и испытания и покрытие исторических/будущих разделов аудита; проверка: все открытые ручные сценарии и все условия отдельных согласий остаются явно открытыми, никакие игровые/системные операции не выполнялись.

## 6. Сократить руководства и подготовить навигацию поставки

- [ ] 6.1 Сократить docs/BACKEND.md до руководства запуска/настройки/migration и технической справки, перенести полезную схему слоёв, примеры HTTP/proxy и диагностику секретов из удаляемых документов. Проверка: примеры соответствуют package.json/HTTP schemas, локальные ссылки ведут на сохраняемые packaged-документы, полноценный нормативный API не продублирован.
- [ ] 6.2 Сократить docs/WEB_UI.md, PORTABLE_WINDOWS.md и PORTABLE_UPGRADE.md до автономных инструкций, сохранив предупреждения, backup/rollback и ограничения переноса. Проверка: сценарий запуска/установки/обновления описан без OpenSpec CLI и не обещает save-and-exit, веб-выбор произвольной папки, default admin/admin или пройденную ручную приёмку.
- [ ] 6.3 Обновить README.md, docs/CODE_STYLE.md и при необходимости навигационные правила AGENTS.md под specs/changes и TESTING вместо CONTEXT/ROADMAP. Проверка: инструкции не требуют обновлять удаляемые файлы, исходные ограничения безопасности сохранены, локальные ссылки репозитория и packaged guides валидны.
- [ ] 6.4 Изменить в scripts/build-portable.ps1 только список руководств на BACKEND, WEB_UI, PORTABLE_WINDOWS, PORTABLE_UPGRADE, RESEARCH, TESTING, CODE_STYLE; проверить наличие всех исходных файлов и корректную ссылку генерируемого README ZIP. Не менять payload приложения, зависимости или native/runtime-комплектацию.
- [ ] 6.5 Сверить все строки аудита, выполнить Prettier для затронутых Markdown/YAML и проверить ссылки сохраняемых документов; проверка: требования перенесены, а сохраняемые руководства не зависят от будущих удалённых файлов или отсутствующих в ZIP specs/AGENTS/исходников как локальных hyperlink.

## 7. Удалить заменённые документы и проверить интеграцию

- [ ] 7.1 После полного аудита удалить только CONTEXT.md, ROADMAP.md, docs/WEB_MIGRATION_PLAN.md, ARCHITECTURE.md, HTTP_API.md, WINDOWS_SECRETS.md и KNOWN_LIMITATIONS.md; проверить diff и отсутствие ссылок на них в активных документах/скриптах/правилах. Исторические упоминания в этом change не считать активными навигационными ссылками.
- [ ] 7.2 Выполнить `openspec validate --all --strict`, Prettier check изменённых Markdown/YAML, проверку файлов/якорей Markdown-ссылок репозитория и `git diff --check`; проверить, что отсутствуют изменения src/**, windows/**, зависимостей и пользовательских данных, а skip_specs не привёл к созданию delta-specs этого change.
- [ ] 7.3 Выполнить pnpm typecheck, pnpm lint, pnpm test, pnpm build и затем pnpm test:web; проверить фактические exit codes и сохранить их в новом разделе TESTING, не подменяя исторический отчёт. Отдельно запустить pnpm format:check и честно зафиксировать прежний долг, не форматируя незатронутые файлы.
- [ ] 7.4 После процессных/браузерных тестов выполнить pnpm dist:portable и pnpm test:portable -Archive <новый ZIP>; проверить комплектность семи руководств, README, файлы/якоря всех локальных Markdown-ссылок внутри распакованного ZIP и отсутствие необходимости в OpenSpec/.agents. Все запуски — на временных фикстурах, без игры/реестра/роутера.
- [ ] 7.5 Завершить новый отчёт миграции в docs/TESTING.md: команды/окружение/дата, ревизия и проверенный артефакт, успехи и ограничения, отсутствие новой ручной приёмки. Проверить форматирование/ссылки после записи отчёта и отметить, если ZIP собран до итогового отчёта; не выдавать этот change за готовность Windows-релиза.

## Workflow follow-up

- После просмотра пользователем итогового diff и результатов проверок отдельно запросить архивирование изменения; архивирование не входит в задачи реализации и не отмечает ручные испытания выполненными.
- Дальнейшие функциональные предложения (credentials, Linux/Wine/Docker) оформлять самостоятельными изменениями только после согласования их объёма и приоритетов.
