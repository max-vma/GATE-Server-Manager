import { Download, FileCode2, Save, Search, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { SandboxOption } from '../../../shared/sandbox'
import { PageTitle } from '../components/common'
import { Button } from '../components/ui/button'
import { Switch } from '../components/ui/switch'
import { perform } from '../stores/app'
import { CATEGORIES } from './sandbox-model'

interface SandboxHeaderProps {
  world: string
  active: boolean
  dirty: boolean
  reload: () => Promise<void>
}

export function SandboxHeader({
  world,
  active,
  dirty,
  reload,
}: SandboxHeaderProps): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <PageTitle
      eyebrow="CONFIGURATION / SANDBOX"
      title={t('Параметры мира')}
      description={`${world} / SandboxSettings.ini`}
      actions={
        <>
          <Button
            variant="secondary"
            disabled={active || dirty}
            onClick={() => {
              void perform(() => window.api.sandbox.import(), false).then(() => reload())
            }}
          >
            <Upload size={15} />
            {t('Импорт')}
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              void perform(() => window.api.sandbox.export(), false)
            }}
          >
            <Download size={15} />
            {t('Экспорт')}
          </Button>
        </>
      }
    />
  )
}

interface SandboxFilterProps {
  search: string
  onSearch: (value: string) => void
  category: string
  onCategory: (value: string) => void
  raw: boolean
  onToggleRaw: () => void
}

export function SandboxFilter({
  search,
  onSearch,
  category,
  onCategory,
  raw,
  onToggleRaw,
}: SandboxFilterProps): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="filter-bar">
      <div className="search-input">
        <Search size={15} />
        <input
          placeholder={t('Поиск параметров…')}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
      </div>
      <select
        value={category}
        onChange={(event) => onCategory(event.target.value)}
        aria-label={t('Все категории')}
      >
        <option value="all">{t('Все категории')}</option>
        {Object.entries(CATEGORIES).map(([key, label]) => (
          <option key={key} value={key}>
            {t(label)}
          </option>
        ))}
      </select>
      <Button variant={raw ? 'secondary' : 'ghost'} onClick={onToggleRaw}>
        <FileCode2 size={15} />
        {t('Исходный INI')}
      </Button>
    </div>
  )
}

export interface SandboxInputProps {
  option: SandboxOption
  label: string
  value: number | boolean
  active: boolean
  onChange: (next: number | boolean) => void
}

function NumberInput({
  option,
  label,
  value,
  active,
  onChange,
}: SandboxInputProps): React.JSX.Element {
  const numeric = Number(value)
  const ranged = option.min !== undefined && option.max !== undefined

  return (
    <>
      {ranged ? (
        <input
          type="range"
          aria-label={label}
          min={option.min}
          max={option.max}
          step={0.05}
          value={numeric}
          disabled={active}
          onChange={(event) => onChange(Number(event.target.value))}
        />
      ) : null}
      <input
        id={option.key}
        type="number"
        min={option.min}
        max={option.max}
        step="any"
        value={Number.isFinite(numeric) ? numeric : ''}
        disabled={active}
        onChange={(event) => onChange(event.target.valueAsNumber)}
      />
    </>
  )
}

export function SandboxInput(props: SandboxInputProps): React.JSX.Element {
  const { option, value, active, onChange } = props
  const { i18n } = useTranslation()

  if (option.type === 'boolean') {
    return (
      <Switch
        id={option.key}
        checked={Boolean(value)}
        disabled={active}
        onCheckedChange={onChange}
      />
    )
  }

  if (option.type === 'select') {
    return (
      <select
        id={option.key}
        value={Number(value)}
        disabled={active}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {option.options?.map((entry) => (
          <option key={entry.value} value={entry.value}>
            {i18n.language === 'en' ? String(entry.value) : entry.label}
          </option>
        ))}
      </select>
    )
  }

  return <NumberInput {...props} />
}

interface SandboxFooterProps {
  dirty: boolean
  count: number
  active: boolean
  raw: boolean
  saving: boolean
  onResetCategory: () => void
  onSave: () => Promise<void>
}

export function SandboxFooter({
  dirty,
  count,
  active,
  raw,
  saving,
  onResetCategory,
  onSave,
}: SandboxFooterProps): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="sticky-save">
      <span className="muted">
        {dirty
          ? `${t('Изменено')}: ${count}`
          : t('Неизвестные параметры и комментарии сохраняются.')}
      </span>
      <div className="actions">
        <Button variant="secondary" disabled={active || raw} onClick={onResetCategory}>
          {t('Сбросить категорию')}
        </Button>
        <Button
          disabled={!dirty || active || saving}
          onClick={() => {
            void onSave()
          }}
        >
          <Save size={15} />
          {t('Сохранить')}
        </Button>
      </div>
    </div>
  )
}
