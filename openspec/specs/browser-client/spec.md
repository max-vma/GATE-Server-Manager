# browser-client

## Purpose

Описывает поведение браузерного интерфейса при подключении к backend, обновлении
состояния, редактировании форм и выполнении подтверждаемых действий. Сетевой контракт
принадлежит [http-api](../http-api/spec.md), а правила credentials —
[administrator-auth](../administrator-auth/spec.md).

## Requirements

### Requirement: Browser uses the typed same-origin API

Браузерный клиент SHALL обращаться к backend через типизированный HTTP API того же
origin. Он не SHALL использовать preload, произвольные системные пути или команды ОС.
Клиент отображает состояние backend и ошибки соединения, не выдавая недоступность
backend за остановку игры или завершение операции.

#### Scenario: Browser-only client

- **WHEN** пользователь открывает интерфейс в обычном браузере
- **THEN** интерфейс работает через HTTP API без native bridge и не получает произвольный доступ к компьютеру backend

#### Scenario: Request IDs work over LAN HTTP

- **WHEN** пользователь открывает панель по LAN HTTP и браузер не предоставляет `crypto.randomUUID`
- **THEN** клиент создаёт UUID v4 через `crypto.getRandomValues` для команд и импорта файлов, сохраняя проверки сессии/CSRF/instance и сверку потерянного ответа по исходному requestId без автоматического повтора мутации

### Requirement: Snapshot and event stream resynchronization

Клиент SHALL получить snapshot перед подпиской на события и применять только новые
события согласованного instance/cursor. При разрыве соединения или необходимости
resynchronization он получает актуальный snapshot и восстанавливает поток без повторного
выполнения мутаций. Обновления с сервера SHALL NOT стирать несохранённые локальные поля
редактора; независимые вкладки могут иметь разные черновики.

#### Scenario: Reconnect after an event-stream gap

- **WHEN** курсор потока больше не может быть восстановлен
- **THEN** клиент загружает новый snapshot и продолжает наблюдение, не повторяя ранее отправленную команду

#### Scenario: Remote update while a form is dirty

- **WHEN** другая вкладка сохраняет изменения, пока форма локально изменена
- **THEN** обновление состояния не затирает текущий черновик пользователя

### Requirement: Mutations are never implicitly replayed

Клиент SHALL NOT автоматически повторять изменяющий запрос после потери ответа,
переподключения, повторной аутентификации или рестарта backend. Для выяснения результата
он может запросить состояние исходного requestId в том же runtime. Если результат
неизвестен или runtime instance изменился, UI сообщает неопределённость и оставляет
решение о повторе оператору.

#### Scenario: Mutation response is lost

- **WHEN** соединение пропадает после отправки команды
- **THEN** клиент проверяет requestId чтением, но не отправляет команду повторно автоматически

### Requirement: Dirty drafts survive reauthentication but are not durable

При истечении сессии клиент SHALL показывать повторный вход, сохраняя доступный в памяти
черновик той же вкладки. После успешного входа форма остаётся доступной для продолжения
работы. Клиент не обещает сохранение черновика после закрытия или перезагрузки вкладки
либо браузера.

#### Scenario: Reauthentication with an unsaved form

- **WHEN** срок сессии истёк при наличии несохранённых полей и пользователь входит снова
- **THEN** поля черновика остаются в открытой вкладке

### Requirement: Destructive and navigation actions require confirmation

Клиент SHALL запрашивать явное подтверждение для опасных действий, включая принудительную
остановку и восстановление backup, и предупреждать о потере несохранённых изменений при
навигации. Отмена подтверждения не отправляет мутацию и не очищает форму. Подтверждение
принудительной остановки не означает гарантированное сохранение игры.

#### Scenario: User cancels a confirmed action

- **WHEN** пользователь отменяет диалог опасного действия
- **THEN** команда не отправляется, а текущий черновик сохраняется

### Requirement: File selection transfers bytes, not client paths

Импорт SHALL передавать выбранные в браузере байты файла через ограниченный файловый API,
не клиентский путь. Экспорт формируется backend и скачивается браузером по ограниченной
одноразовой ссылке. Проверки размера, сессии, staging и содержимого архивов определяются
[http-api](../http-api/spec.md) и [worlds-backups](../worlds-backups/spec.md).

#### Scenario: Import a browser-selected file

- **WHEN** пользователь выбирает файл для импорта
- **THEN** backend получает содержимое файла, но не локальный путь компьютера пользователя

## References

- [Клиентский транспорт](../../../src/renderer/src/client/transport.ts), [состояние](../../../src/renderer/src/client/state.ts), [поток событий](../../../src/renderer/src/client/event-stream.ts), [файлы](../../../src/renderer/src/client/files.ts), [API](../../../src/renderer/src/client/browser-api.ts).
- [Грязные формы](../../../src/renderer/src/hooks/use-dirty.ts), [snapshot hook](../../../src/renderer/src/hooks/use-snapshot.ts), [store](../../../src/renderer/src/stores/app.ts), [диалоги](../../../src/renderer/src/client/dialogs.tsx).
- [Browser E2E](../../../tests/browser/app.spec.ts), [действия UI](../../../tests/browser-actions.test.ts), [клиентский транспорт](../../../tests/web-client.test.ts).
- [HTTP transport](../http-api/spec.md), [administrator auth](../administrator-auth/spec.md), [server lifecycle](../server-lifecycle/spec.md), [user guide](../../../docs/WEB_UI.md), [test evidence](../../../docs/TESTING.md).
