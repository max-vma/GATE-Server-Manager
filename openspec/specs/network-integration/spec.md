# network-integration

## Purpose

Фиксирует сетевые интеграции backend с UDP Query и UPnP IGD для Abiotic Factor.
Конфликты игровых процессов и readiness определяет
[server-lifecycle](../server-lifecycle/spec.md); настройки транспорта панели —
[http-api](../http-api/spec.md).

## Requirements

### Requirement: Check UDP port availability before game launch

Перед запуском игры backend SHALL проверять, что настроенные игровые и Query UDP-порты
доступны. Для LANOnly также учитывается используемый игрой дополнительный UDP-порт.
Обнаруженный конфликт блокирует запуск, а backend не завершает и не присваивает
посторонний процесс.

#### Scenario: Configured UDP port is occupied

- **WHEN** игровой, Query или применимый LANOnly UDP-порт занят
- **THEN** запуск игры отклоняется, чужой процесс остаётся нетронутым

### Requirement: Query readiness and player data are distinct

Положительный A2S_INFO Query SHALL подтверждать только query-readiness игры. Приложение
не гарантирует наличие полных A2S_PLAYER данных и не выводит из Query-ответа возможность
подключения игроков через интернет. Сетевая ошибка или неполный ответ отражаются как
недоступность соответствующих данных, а не как доказательство остановки процесса.

#### Scenario: Query responds without complete player information

- **WHEN** A2S_INFO отвечает, но A2S_PLAYER данные отсутствуют или неполны
- **THEN** query-readiness отделена от доступности списка игроков и не обещает WAN-доступ

### Requirement: UPnP mappings are finite and owned

Если включена UPnP-интеграция и LANOnly выключен, backend SHALL запрашивать UDP mappings
только для настроенных игровых и Query-портов. Аренда ограничена TTL 120 секунд и
продлевается каждые 60 секунд, пока интеграция активна. Одинаковые порты не дублируются.
При остановке приложение удаляет только правила, принадлежность которых проверена;
чужие или неоднозначные правила не перезаписываются и не удаляются. LANOnly не создаёт
UPnP mappings.

#### Scenario: Owned mapping is stopped

- **WHEN** UPnP-интеграция останавливается после создания принадлежащих приложению правил
- **THEN** продление прекращается и удаляются только подтверждённо принадлежащие правила

#### Scenario: Existing foreign mapping conflicts

- **WHEN** порт уже занят UPnP-правилом другого хоста/приложения
- **THEN** чужое правило сохраняется, а результат отображает частичный отказ

### Requirement: UPnP success is not external reachability proof

Принятие mapping роутером SHALL NOT считаться подтверждением Windows Firewall,
публичного IPv4, отсутствия CG-NAT или доступности сервера извне. Приложение не SHALL
обещать NAT-PMP: используемая интеграция основана на UPnP IGD. Проверка реального роутера,
WAN-доступа и firewall требует отдельной приёмки.

#### Scenario: Router accepts a mapping

- **WHEN** UPnP роутер принимает запрос на mapping
- **THEN** UI сообщает только результат UPnP и не объявляет интернет-доступ подтверждённым

## References

- [UDP checks and Query adapter](../../../src/main/network/index.ts), [Query implementation](../../../src/main/abiotic/query.ts), [UPnP lifecycle](../../../src/main/network/upnp.ts), [UPnP client](../../../src/main/network/upnp-client.ts).
- [UPnP tests with simulated router](../../../tests/upnp.test.ts), [network UI test](../../../tests/network-page.test.tsx), [monitoring tests](../../../tests/monitoring.test.ts).
- [Датированные игровые и UPnP источники и ограничения](../../../docs/RESEARCH.md), [lifecycle](../server-lifecycle/spec.md), [ручная/сетевая приёмка](../../../docs/TESTING.md).
