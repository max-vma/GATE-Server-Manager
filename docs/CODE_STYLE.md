# Стиль кода GATE Server Manager

Документ описывает единый стиль и инструменты проверки для `src/**` и `tests/**`.
Правила действуют для всей команды и для последующих сессий AI-агентов.

## 1. Принципы

- **Форматирование — только Prettier.** Не спорьте с Prettier вручную и не добавляйте
  форматирующие правила ESLint; `eslint-config-prettier` подключается последним и отключает
  конфликтующие правила.
- **ESLint отвечает за семантику:** именование, управляющие конструкции, типы, границы слоёв,
  импорты, доступность и React-практики, а также ограничения сложности и размера.
- **Читаемость важнее краткости.** Большие страницы и компоненты делятся на небольшие модули;
  длинные функции разбиваются на хелперы и хуки; повторяющиеся выражения выносятся в константы.
- **Поведение и безопасность не меняются ради стиля.** Backend владеет системными операциями,
  браузер использует типизированный HTTP client, входы/сессия/Origin/CSRF валидируются, `spawn` вызывается
  с массивами аргументов и `shell: false`.
- **Нет локальных отключений правил.** В `src/` и `tests/` не должно быть `eslint-disable`,
  `@ts-ignore`, `@ts-expect-error` и `any` без крайней необходимости (сейчас их нет).

## 2. Команды

```bash
pnpm format        # prettier --write .
pnpm format:check  # проверка форматирования
pnpm lint          # eslint .
pnpm lint:fix      # eslint . --fix (после него запускайте prettier)
pnpm check         # format:check + lint + typecheck + test
pnpm build         # typecheck + Vite backend/web
```

Если `pnpm` не находится в `PATH`, используйте `corepack pnpm <команда>`. Для скриптов,
которые внутри вызывают `pnpm` (`check`, `build`, `dev`), нужен доступный `pnpm`
в `PATH` (например, временный shim, вызывающий `corepack pnpm`).

## 3. Форматирование (`.prettierrc.json`)

| Параметр                    | Значение                         |
| --------------------------- | -------------------------------- |
| Кавычки                     | одинарные (`singleQuote: true`)  |
| Точка с запятой             | не используется (`semi: false`)  |
| Висячие запятые             | везде (`trailingComma: "all"`)   |
| Ширина строки               | 100                              |
| Отступ                      | 2 пробела, без табов             |
| Перевод строки              | LF                               |
| Скобки у стрелочных функций | всегда (`arrowParens: "always"`) |

`.prettierignore` исключает зависимости, результаты сборки, `pnpm-lock.yaml`, `build`,
`resources`, `test-results`, а также исторические документы `docs/REMEDIATION_PLAN.md`,
`docs/RESEARCH.md`, `INIT.md`, `ROADMAP.md`.

## 4. ESLint (`eslint.config.js`)

Конфигурация плоская (ESLint 10), TypeScript-правила TypeChecked (`recommendedTypeChecked`,
`projectService: true`). `linterOptions.reportUnusedDisableDirectives: 'error'`.

### 4.1. Именование и структура модулей

- Файлы в `src/**` — `kebab-case` (`unicorn/filename-case`).
- В `src/**` только именованные экспорты (`import-x/no-default-export`).
  Исключения — модули, требуемые инструментами (`eslint.config.js`, конфиги Vite/Vitest).
- Переменные: `camelCase`, `UPPER_CASE` (константы) или `PascalCase` (компоненты/типы);
  функции: `camelCase` или `PascalCase` для компонентов; типы и интерфейсы — `PascalCase`;
  параметры — `camelCase` (ведущее `_` допустимо).
- Интерфейсы предпочитаются псевдонимам типов для объектов
  (`@typescript-eslint/consistent-type-definitions`).
- Импорты типов — через `import type` / inline `type` (`consistent-type-imports`).

### 4.2. Управляющие конструкции

- `curly: all`, `no-else-return`, `no-lonely-if`, `no-nested-ternary`, `no-useless-return`.
- `eqeqeq: always`; для проверки `null`/`undefined` используйте `isNil()` из
  `renderer/src/lib/utils.ts` или явные сравнения.
- `max-statements-per-line: 1`, `one-var: never`, `no-multi-assign`, `no-sequences`,
  `no-param-reassign` (свойства менять можно), `no-implicit-coercion`, `no-mixed-operators`.
- `no-console: error` — для журналирования используется сервис логирования или `logger`.
- Пустые строки (`@stylistic/padding-line-between-statements`):
  пустая строка перед `return`, после `const`/`let`/`var` перед другими инструкциями
  (между объявлениями подряд можно без пустой строки), вокруг блочных конструкций.
- Между членами классов — пустая строка (`@stylistic/lines-between-class-members`).

### 4.3. Сложность и размеры

Для всего кода (кроме `tests/**`):

| Правило                  | Порог                                 |
| ------------------------ | ------------------------------------- |
| `complexity`             | 12                                    |
| `max-depth`              | 3                                     |
| `max-lines`              | 250 (без пустых строк и комментариев) |
| `max-lines-per-function` | 60 (без пустых строк и комментариев)  |
| `max-nested-callbacks`   | 3                                     |
| `max-params`             | 4                                     |

Практика: выносите части JSX в отдельные компоненты, логику формы/редактора — в хуки
(`useConfigForm`, `useSandboxEditor`), работу с DOM/событиями — в небольшие функции.
Если модуль приближается к 250 строкам, делите его по ответственности (например,
`dashboard.tsx`, `dashboard-hero.tsx`, `dashboard-panels.tsx`, `dashboard-charts.tsx`).

### 4.4. TypeScript

- `consistent-type-imports`, `consistent-type-definitions: interface`,
  `array-type: array-simple` (`T[]`, `Array<A | B>`).
- `no-non-null-assertion` — предупреждение. В renderer не используйте `!` для snapshot:
  берите его через `useSnapshot()` (хук сам бросает понятную ошибку, если данных ещё нет).
  В тестах правило отключено.
- `switch-exhaustiveness-check`, `restrict-template-expressions` (числа разрешены),
  `prefer-nullish-coalescing`, `no-unnecessary-condition` — предупреждения.

### 4.5. Импорты и границы слоёв

- Сортировка импортов и экспортов — `simple-import-sort`.
- `import-x/newline-after-import`, `import-x/no-duplicates`.
- Запрещённые направления импортов (`import-x/no-restricted-paths`):
  - `main` (ядро) не может импортировать `renderer` и `backend`;
  - `renderer` (браузер) не может импортировать `main`, `backend`, `adapters`;
  - `shared` не может импортировать `main`, `renderer`, `backend`, `adapters`;
  - `backend` и `adapters` не могут импортировать UI; adapters не импортирует backend.
- Renderer не может импортировать Electron и Node-встроенные модули — системные операции
  доступны только через `client/` и явный HTTP allowlist. `window.api`/preload больше нет.
- `shared` не использует Node/Electron API (код выполняется на сервере и в браузере).
- `main`/`backend`/`adapters` не зависят от React и renderer-библиотек или Electron.
- Node-встроенные модули импортируются с префиксом `node:` (`unicorn/prefer-node-protocol`).
- Перехваченная ошибка в `catch` называется `error` (`unicorn/catch-error-name`).

### 4.6. React и доступность (`src/renderer/**`)

- Подключаются `react`, `react-hooks`, `jsx-a11y` (рекомендованные наборы правил).
- Компоненты — объявленные функции с `PascalCase` (`react/function-component-definition`);
  безымянные компоненты — стрелочные функции.
- `react/jsx-no-leaked-render`: условный рендер без утечки `0`/`''` — через тернарный
  оператор `? ... : null`, а не `&&` с числами/строками.
- `react/self-closing-comp`, `react/jsx-no-useless-fragment`, `react/no-danger`,
  `react/no-unstable-nested-components`.
- `react/no-array-index-key` и `react/jsx-max-depth` (8) — предупреждения.
- `no-restricted-imports` запрещает `electron` и Node-модули в renderer.
- UI-тексты передаются через `t('...')`; для условных элементов используйте `? ... : null`.
- Состояние, производное от данных, вычисляется при рендере (например, `changes` по
  идентичности `data`, `dirty = text !== original`), а не дублируется в `useEffect`.
- Для наблюдения за формой используется `useWatch({ control })`, а не `watch()`.

### 4.7. Тесты (`tests/**`)

Для тестов отключены `complexity`, размеры (`max-lines`, `max-lines-per-function`,
`max-nested-callbacks`, `max-params`), `no-non-null-assertion`, `require-await`,
`max-statements-per-line`, `padding-line-between-statements`. Остальные правила (включая
типизированные) действуют: результаты `JSON.parse` типизируйте через утверждение типа.

## 5. Отложенные правила

- `no-magic-numbers` — не включено: в UI и стилях много осмысленных числовых значений
  (размеры иконок, задержки, координаты). Игровые константы (App ID, порты, лимиты) должны
  находиться в адаптере Abiotic Factor и схемах, а не расползаться по коду.
- `react/jsx-no-literals` — не включено: локализация исторически использует русские фразы
  как ключи `t('...')` с частичным `en.json` (см. `docs/REMEDIATION_PLAN.md`, D1). При
  переходе на полные ключи правило можно включить.

## 6. Организация страниц renderer

- Страница (`pages/<name>.tsx`) отвечает за загрузку данных и композицию; крупные части
  выносятся в `*-panels.tsx`, `*-controls.tsx`, `*-rows.tsx`, `*-welcome.tsx`, а чистые
  функции и типы — в `*-model.ts`.
- Общие хуки: `hooks/use-snapshot.ts`, `hooks/use-resource.ts`, `hooks/use-dirty.ts`,
  `hooks/use-app-events.ts`.
- Layout и маршрутизация: `components/layout.tsx`, `routes.tsx`, `navigation.ts`, `app.tsx`.
- Утилиты форматирования (`bytes`, `duration`, `date`, `isNil`, `cn`) — в `lib/utils.ts`.

## 7. Проверка перед завершением задачи

1. `pnpm format` (или `pnpm format:check`).
2. `pnpm lint` — цель: 0 ошибок и 0 предупреждений.
3. `pnpm typecheck`.
4. `pnpm test`.
5. `pnpm build`.
6. При изменении UI/сценариев — `pnpm test:web` (Chromium, production backend/web в `out/`).
   Для Windows-поставки — `pnpm dist:portable`, затем `pnpm test:portable -Archive <ZIP>`.
7. Обновить `ROADMAP.md` и `CONTEXT.md`, зафиксировав реальные результаты и оставшиеся
   ограничения.
