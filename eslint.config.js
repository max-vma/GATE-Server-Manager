import { builtinModules } from 'node:module'
import js from '@eslint/js'
import stylistic from '@stylistic/eslint-plugin'
import prettier from 'eslint-config-prettier'
import importX from 'eslint-plugin-import-x'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import react from 'eslint-plugin-react'
import hooks from 'eslint-plugin-react-hooks'
import simpleImportSort from 'eslint-plugin-simple-import-sort'
import unicorn from 'eslint-plugin-unicorn'
import globals from 'globals'
import tseslint from 'typescript-eslint'

const nodeBuiltins = builtinModules.filter((name) => !name.startsWith('node:'))

const complexityRules = {
  complexity: ['warn', 12],
  'max-depth': ['warn', 3],
  'max-lines': ['warn', { max: 250, skipBlankLines: true, skipComments: true }],
  'max-lines-per-function': ['warn', { max: 60, skipBlankLines: true, skipComments: true }],
  'max-nested-callbacks': ['warn', 3],
  'max-params': ['warn', 4],
}

const namingConvention = [
  'error',
  { selector: 'default', format: ['camelCase'], leadingUnderscore: 'allow' },
  { selector: 'import', format: null },
  {
    selector: 'variable',
    format: ['camelCase', 'UPPER_CASE', 'PascalCase'],
    leadingUnderscore: 'allow',
  },
  { selector: 'function', format: ['camelCase', 'PascalCase'] },
  { selector: 'parameter', format: ['camelCase'], leadingUnderscore: 'allow' },
  { selector: 'typeLike', format: ['PascalCase'] },
  { selector: 'enumMember', format: ['UPPER_CASE', 'PascalCase'] },
  { selector: 'classProperty', format: ['camelCase', 'UPPER_CASE'], leadingUnderscore: 'allow' },
  { selector: 'objectLiteralProperty', format: null },
  { selector: 'objectLiteralMethod', format: null },
  { selector: 'typeProperty', format: null },
]

const layerZones = [
  { target: './src/shared', from: './src/adapters' },
  { target: './src/renderer', from: './src/adapters' },
  { target: './src/preload', from: './src/adapters' },
  { target: './src/adapters', from: './src/renderer' },
  { target: './src/adapters', from: './src/preload' },
  { target: './src/adapters', from: './src/backend' },
  { target: './src/adapters', from: './src/main/ipc' },
  { target: './src/adapters', from: './src/main/bootstrap' },
  { target: './src/shared', from: './src/backend' },
  { target: './src/renderer', from: './src/backend' },
  { target: './src/preload', from: './src/backend' },
  { target: './src/main', from: './src/backend' },
  { target: './src/backend', from: './src/renderer' },
  { target: './src/backend', from: './src/preload' },
  { target: './src/backend', from: './src/main/ipc' },
  { target: './src/backend', from: './src/main/bootstrap' },
  { target: './src/renderer', from: './src/main' },
  { target: './src/renderer', from: './src/preload' },
  { target: './src/main', from: './src/renderer' },
  { target: './src/preload', from: './src/main' },
  { target: './src/preload', from: './src/renderer' },
  { target: './src/shared', from: './src/main' },
  { target: './src/shared', from: './src/renderer' },
  { target: './src/shared', from: './src/preload' },
]

export default tseslint.config(
  {
    ignores: [
      'out/**',
      'dist/**',
      'node_modules/**',
      'coverage/**',
      'test-results/**',
      'build/**',
      'resources/**',
      'scripts/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [...tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: {
      '@stylistic': stylistic,
      'import-x': importX,
      'simple-import-sort': simpleImportSort,
      unicorn,
    },
    rules: {
      // Layout and control flow (formatting itself belongs to Prettier).
      'max-statements-per-line': ['error', { max: 1 }],
      'one-var': ['error', 'never'],
      curly: ['error', 'all'],
      'no-else-return': 'error',
      'no-lonely-if': 'error',
      'no-nested-ternary': 'error',
      'no-multi-assign': 'error',
      'no-sequences': 'error',
      'no-useless-return': 'error',
      'no-param-reassign': ['error', { props: false }],
      'no-implicit-coercion': 'error',
      'no-mixed-operators': 'warn',
      'no-console': 'error',
      eqeqeq: ['error', 'always'],
      'prefer-const': 'error',
      '@stylistic/padding-line-between-statements': [
        'error',
        { blankLine: 'always', prev: '*', next: 'return' },
        { blankLine: 'always', prev: ['const', 'let', 'var'], next: '*' },
        { blankLine: 'any', prev: ['const', 'let', 'var'], next: ['const', 'let', 'var'] },
        { blankLine: 'always', prev: 'block-like', next: '*' },
        { blankLine: 'always', prev: '*', next: 'block-like' },
      ],
      '@stylistic/lines-between-class-members': [
        'error',
        'always',
        { exceptAfterSingleLine: false },
      ],

      ...complexityRules,

      // TypeScript semantics.
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
      '@typescript-eslint/array-type': ['error', { default: 'array-simple' }],
      '@typescript-eslint/no-non-null-assertion': 'warn',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/prefer-nullish-coalescing': 'warn',
      '@typescript-eslint/no-unnecessary-condition': 'warn',
      '@typescript-eslint/naming-convention': namingConvention,

      // Imports and layer boundaries.
      'simple-import-sort/imports': 'error',
      'simple-import-sort/exports': 'error',
      'import-x/newline-after-import': 'error',
      'import-x/no-duplicates': 'error',
      'import-x/no-restricted-paths': ['error', { zones: layerZones }],
      'unicorn/prefer-node-protocol': 'error',
      'unicorn/catch-error-name': ['error', { name: 'error' }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'import-x/no-default-export': 'error',
      'unicorn/filename-case': ['error', { case: 'kebabCase' }],
    },
  },
  {
    files: ['src/main/**/*.{ts,tsx}', 'src/preload/**/*.{ts,tsx}', 'tests/**/*.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['src/renderer/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { react, 'react-hooks': hooks, 'jsx-a11y': jsxA11y },
    settings: { react: { version: '19.3.1' } },
    rules: {
      ...react.configs.flat.recommended.rules,
      ...react.configs.flat['jsx-runtime'].rules,
      ...jsxA11y.flatConfigs.recommended.rules,
      ...hooks.configs.flat.recommended.rules,
      'react/prop-types': 'off',
      'react/jsx-no-leaked-render': 'error',
      'react/self-closing-comp': 'error',
      'react/jsx-no-useless-fragment': 'error',
      'react/function-component-definition': [
        'error',
        { namedComponents: 'function-declaration', unnamedComponents: 'arrow-function' },
      ],
      'react/no-array-index-key': 'warn',
      'react/jsx-max-depth': ['warn', { max: 8 }],
      'react/no-unstable-nested-components': 'error',
      'react/no-danger': 'error',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['electron', 'node:*', ...nodeBuiltins],
              message: 'Renderer must use window.api or shared modules only.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/shared/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['electron', 'node:*', ...nodeBuiltins],
              message: 'Shared code runs in every process and cannot use Node or Electron APIs.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/main/**/*.{ts,tsx}', 'src/preload/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-*'],
              message: 'Main and preload processes must not depend on renderer libraries.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/require-await': 'off',
      complexity: 'off',
      'max-lines': 'off',
      'max-lines-per-function': 'off',
      'max-nested-callbacks': 'off',
      'max-params': 'off',
      'max-statements-per-line': 'off',
      '@stylistic/padding-line-between-statements': 'off',
    },
  },
  {
    files: [
      'src/backend/**/*.ts',
      'src/adapters/**/*.ts',
      'src/main/application*.ts',
      'src/main/commands/**/*.ts',
      'src/main/logging/**/*.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['electron', 'electron-log', 'electron-log/*', 'react', 'react-*'],
              message: 'Core and backend must not depend on Electron or UI libraries.',
            },
          ],
        },
      ],
    },
  },
  prettier,
)
