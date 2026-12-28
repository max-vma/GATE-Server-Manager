import { FolderOpen, Save } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import type { Settings } from '../../../shared/schemas'
import { settingsSchema } from '../../../shared/schemas'
import type { AppInfo } from '../../../shared/types'
import { api, isWeb } from '../client'
import { saveSettings } from '../client/browser-api'
import { BackendPaths } from '../components/backend-paths'
import { Notice, PageTitle, Panel } from '../components/common'
import { Button } from '../components/ui/button'
import { Switch } from '../components/ui/switch'
import { useDirty } from '../hooks/use-dirty'
import { useSnapshot } from '../hooks/use-snapshot'
import { perform, unwrap, useAppStore } from '../stores/app'

const TOGGLES = [
  ['launchAtLogin', 'Запуск вместе с Windows'],
  ['startServerOnLaunch', 'Запуск сервера при открытии'],
  ['closeToTray', 'Сворачивать в трей при закрытии'],
  ['notifications', 'Уведомления Windows'],
  ['updateBeforeStart', 'Обновлять сервер перед запуском'],
  ['autoRestart', 'Перезапуск после падения'],
  ['backupEnabled', 'Плановые резервные копии'],
] as const

const NUMBERS = [
  ['restartAttempts', 'Лимит попыток перезапуска', 1, 5],
  ['backupIntervalMinutes', 'Интервал копирования, мин', 15, 10080],
  ['backupRetention', 'Хранить копий', 1, 200],
  ['monitoringIntervalSeconds', 'Интервал мониторинга, с', 2, 30],
] as const

interface SettingsPanelProps {
  draft: Settings
  onChange: (next: Settings) => void
}

function SettingsHeader({
  disabled,
  onSave,
}: {
  disabled: boolean
  onSave: () => Promise<void>
}): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <PageTitle
      eyebrow="SYSTEM / PREFERENCES"
      title={t('Настройки приложения')}
      description={t('Локальные настройки и автоматизация.')}
      actions={
        <Button
          disabled={disabled}
          onClick={() => {
            void onSave()
          }}
        >
          <Save size={15} />
          {t('Сохранить')}
        </Button>
      }
    />
  )
}

function BehaviorPanel({ draft, onChange }: SettingsPanelProps): React.JSX.Element {
  const { t } = useTranslation()
  const desktop = useSnapshot().app.capabilities?.desktop !== false

  return (
    <Panel title={t('Поведение приложения')}>
      <div className="preference-row">
        <label htmlFor="language">{t('Язык интерфейса')}</label>
        <select
          id="language"
          value={draft.language}
          onChange={(event) =>
            onChange({ ...draft, language: event.target.value as Settings['language'] })
          }
        >
          <option value="ru">Русский</option>
          <option value="en">English</option>
        </select>
      </div>
      {TOGGLES.filter(
        ([key]) =>
          desktop ||
          !['launchAtLogin', 'startServerOnLaunch', 'closeToTray', 'notifications'].includes(key),
      ).map(([key, label]) => (
        <div className="preference-row" key={key}>
          <label htmlFor={key}>{t(label)}</label>
          <Switch
            id={key}
            checked={draft[key]}
            onCheckedChange={(value) => onChange({ ...draft, [key]: value })}
          />
        </div>
      ))}
    </Panel>
  )
}

function LimitsPanel({ draft, onChange }: SettingsPanelProps): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <Panel title={t('Интервалы и ограничения')}>
      {NUMBERS.map(([key, label, min, max]) => (
        <div className="preference-row" key={key}>
          <label htmlFor={key}>{t(label)}</label>
          <input
            id={key}
            type="number"
            min={min}
            max={max}
            value={Number.isFinite(draft[key]) ? draft[key] : ''}
            onChange={(event) => onChange({ ...draft, [key]: event.target.valueAsNumber })}
          />
        </div>
      ))}
      <div className="preference-row">
        <label htmlFor="log-level">{t('Уровень журнала')}</label>
        <select
          id="log-level"
          value={draft.logLevel}
          onChange={(event) =>
            onChange({ ...draft, logLevel: event.target.value as Settings['logLevel'] })
          }
        >
          {['error', 'warn', 'info', 'debug'].map((level) => (
            <option key={level}>{level}</option>
          ))}
        </select>
      </div>
    </Panel>
  )
}

function StoragePanel({ app, dirty }: { app: AppInfo; dirty: boolean }): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <Panel title={t('Локальное хранилище')}>
      <label className="field">
        <span>{t('Директория резервных копий')}</span>
        <code className="path-text">{app.backupDirectory}</code>
      </label>
      <Button
        variant="secondary"
        disabled={dirty || app.capabilities?.desktop === false}
        onClick={() => {
          void perform(() => api.backups.selectDirectory())
        }}
      >
        <FolderOpen size={15} />
        {t('Выбрать папку')}
      </Button>
      {app.capabilities?.desktop === false ? <BackendPaths /> : null}
      <label className="field storage-info">
        <span>USER DATA</span>
        <code className="path-text">{app.userData}</code>
      </label>
      <p className="muted">
        SAFE STORAGE:{' '}
        <span className={app.secureStorage ? 'success' : 'danger'}>
          {app.secureStorage ? 'AVAILABLE' : 'UNAVAILABLE'}
        </span>
      </p>
      <Button
        variant="ghost"
        onClick={() => {
          void perform(() => api.app.openLogs(), false)
        }}
      >
        {t(
          app.capabilities?.desktop === false
            ? 'Скачать журнал приложения'
            : 'Открыть журнал приложения',
        )}{' '}
        ↗
      </Button>
    </Panel>
  )
}

export function SettingsPage(): React.JSX.Element {
  const snapshot = useSnapshot()
  const [editing, setEditing] = useState<{
    base: Settings
    draft: Settings
    revision?: string
  } | null>(null)
  const [saving, setSaving] = useState(false)
  const { t, i18n } = useTranslation()
  const dirty = editing !== null && JSON.stringify(editing.draft) !== JSON.stringify(editing.base)
  const draft = dirty ? editing.draft : snapshot.settings

  function setDraft(next: Settings): void {
    setEditing({
      base: dirty ? editing.base : snapshot.settings,
      draft: next,
      revision: dirty ? editing.revision : snapshot.app.settingsRevision,
    })
  }

  useDirty(dirty)

  async function save(): Promise<void> {
    const parsed = settingsSchema.safeParse(draft)

    if (!parsed.success) {
      toast.error(t('Проверьте числовые значения.'))

      return
    }

    setSaving(true)

    try {
      await unwrap(
        isWeb() ? saveSettings(parsed.data, editing?.revision) : api.settings.save(parsed.data),
      )
      setEditing(null)
      await i18n.changeLanguage(draft.language)
      await useAppStore.getState().load()
      toast.success(t('Изменения сохранены'))
    } catch {
      /* Central error dialog. */
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <SettingsHeader disabled={!dirty || saving} onSave={save} />
      <BehaviorPanel draft={draft} onChange={setDraft} />
      <div className="two-columns">
        <LimitsPanel draft={draft} onChange={setDraft} />
        <StoragePanel app={snapshot.app} dirty={dirty} />
      </div>
      <Notice>
        {t(
          'Автоперезапуск использует растущую задержку 5–120 секунд и ограничение попыток. Ручное завершение не вызывает перезапуск. Плановые копии требуют остановленного сервера.',
        )}
      </Notice>
    </>
  )
}
