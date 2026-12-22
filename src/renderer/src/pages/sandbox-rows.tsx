import { RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { SandboxOption } from '../../../shared/sandbox'
import type { SandboxDocument } from '../../../shared/types'
import { Empty, Loading, Panel } from '../components/common'
import { Button } from '../components/ui/button'
import { SandboxInput } from './sandbox-controls'
import { originalValue, rowLabel, type SandboxValues } from './sandbox-model'

interface SandboxContentProps {
  data: SandboxDocument | null
  loading: boolean
  raw: boolean
  options: SandboxOption[]
  active: boolean
  changes: SandboxValues
  onUpdate: (updater: (previous: SandboxValues) => SandboxValues) => void
  reload: () => Promise<void>
}

export function SandboxContent({
  data,
  loading,
  raw,
  options,
  active,
  changes,
  onUpdate,
  reload,
}: SandboxContentProps): React.JSX.Element {
  const { t } = useTranslation()

  if (loading) return <Loading />

  if (!data) {
    return (
      <Empty
        title={t('Нет данных')}
        action={
          <Button
            onClick={() => {
              void reload()
            }}
          >
            {t('Повторить')}
          </Button>
        }
      />
    )
  }

  if (raw) {
    return (
      <Panel title={t('Исходный INI')}>
        <pre className="raw-ini">{data.source || '[SandboxSettings]'}</pre>
        <small className="muted">
          {t('Показана сохранённая версия файла; несохранённые изменения видны в редакторе.')}
        </small>
      </Panel>
    )
  }

  return (
    <div className="sandbox-list">
      {options.map((option) => (
        <SandboxRow
          key={option.key}
          option={option}
          stored={Object.hasOwn(data.values, option.key) ? data.values[option.key] : undefined}
          changed={Object.hasOwn(changes, option.key) ? changes[option.key] : undefined}
          active={active}
          onUpdate={onUpdate}
        />
      ))}
    </div>
  )
}

interface SandboxRowProps {
  option: SandboxOption
  stored: string | undefined
  changed: number | boolean | undefined
  active: boolean
  onUpdate: (updater: (previous: SandboxValues) => SandboxValues) => void
}

function ValueHint({
  option,
  original,
  value,
  modified,
}: {
  option: SandboxOption
  original: number | boolean
  value: number | boolean
  modified: boolean
}): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <small>
      {t('По умолчанию')}: <span className="mono">{String(option.defaultValue)}</span>
      {modified ? (
        <>
          {' '}
          · {t('Изменено')}:{' '}
          <span className="mono">
            {String(original)} → {String(value)}
          </span>
        </>
      ) : null}
    </small>
  )
}

function SandboxRow({
  option,
  stored,
  changed,
  active,
  onUpdate,
}: SandboxRowProps): React.JSX.Element {
  const { t, i18n } = useTranslation()
  const original = originalValue(option, stored)
  const modified = changed !== undefined
  const value = changed ?? original
  const label = rowLabel(option, i18n.language)

  function change(next: number | boolean): void {
    onUpdate((previous) => {
      const updated = { ...previous }

      if (next === original && stored !== undefined) delete updated[option.key]
      else updated[option.key] = next

      return updated
    })
  }

  return (
    <div className={`sandbox-row ${modified ? 'modified' : ''}`}>
      <div className="sandbox-label">
        <label htmlFor={option.key}>
          {label}
          {modified ? <span className="changed-dot" /> : null}
        </label>
        <code>{option.key}</code>
        <p>{i18n.language === 'en' ? label : option.description}</p>
        <ValueHint option={option} original={original} value={value} modified={modified} />
      </div>
      <div className="sandbox-input">
        <SandboxInput
          option={option}
          label={label}
          value={value}
          active={active}
          onChange={change}
        />
        <Button
          variant="ghost"
          size="icon"
          disabled={active}
          aria-label={`${t('Сбросить')} ${label}`}
          onClick={() => change(option.defaultValue)}
        >
          <RotateCcw size={14} />
        </Button>
      </div>
    </div>
  )
}
