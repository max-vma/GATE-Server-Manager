import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff, KeyRound, RotateCcw, Save } from 'lucide-react'
import { useEffect, useState } from 'react'
import { type FieldErrors, useForm, type UseFormRegister, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'

import { defaultServerConfig, serverConfigSchema } from '../../../shared/schemas'
import { api, isWeb } from '../client'
import { saveConfig } from '../client/browser-api'
import { Notice, PageTitle, Panel } from '../components/common'
import { Button } from '../components/ui/button'
import { useDirty } from '../hooks/use-dirty'
import { useSnapshot } from '../hooks/use-snapshot'
import { unwrap, useAppStore } from '../stores/app'
import { PasswordStatus } from './password-status'

const configFormSchema = serverConfigSchema.safeExtend({ revision: z.string().optional() })

type ConfigInput = z.input<typeof configFormSchema>
type ConfigOutput = z.output<typeof configFormSchema>

const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

const FIELDS = [
  ['name', 'Название сервера', 'text'],
  ['maxPlayers', 'Максимум игроков', 'number'],
  ['port', 'Игровой порт', 'number'],
  ['queryPort', 'Query-порт', 'number'],
  ['world', 'Активный мир', 'text'],
] as const

interface ServerFieldsProps {
  register: UseFormRegister<ConfigInput>
  errors: FieldErrors<ConfigInput>
}

function ServerFields({ register, errors }: ServerFieldsProps): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="form-grid">
      {FIELDS.map(([key, label, type]) => (
        <label className={key === 'name' ? 'field span-2' : 'field'} key={key}>
          <span>{t(label)}</span>
          <input
            {...register(key, { valueAsNumber: type === 'number' })}
            type={type}
            aria-invalid={Boolean(errors[key])}
          />
          <small className="field-error">{errors[key]?.message}</small>
          {key === 'maxPlayers' ? (
            <small>{t('Более 6 игроков не рекомендовано разработчиками.')}</small>
          ) : null}
          {key === 'world' ? <small>{t('Имя папки мира. По умолчанию Cascade.')}</small> : null}
        </label>
      ))}
    </div>
  )
}

interface PasswordFieldProps {
  register: UseFormRegister<ConfigInput>
  error?: string
  onGenerate: () => void
}

function PasswordField({ register, error, onGenerate }: PasswordFieldProps): React.JSX.Element {
  const { t } = useTranslation()
  const [visible, setVisible] = useState(false)

  return (
    <label className="field">
      <span>{t('Пароль сервера')}</span>
      <div className="input-action">
        <input
          {...register('password')}
          type={visible ? 'text' : 'password'}
          autoComplete="new-password"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t(visible ? 'Скрыть пароль' : 'Показывать пароль')}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('Сгенерировать пароль')}
          onClick={onGenerate}
        >
          <KeyRound size={17} />
        </Button>
      </div>
      <small className="field-error">{error}</small>
    </label>
  )
}

interface ConfigFooterProps {
  isDirty: boolean
  isSubmitting: boolean
  submitLabel: string
  onReset: () => void
}

function ConfigFooter({
  isDirty,
  isSubmitting,
  submitLabel,
  onReset,
}: ConfigFooterProps): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="form-footer">
      <span className="muted">
        {isDirty ? t('Есть несохранённые изменения') : t('Параметры сохранены локально')}
      </span>
      <div className="actions">
        <Button type="button" variant="secondary" onClick={onReset}>
          <RotateCcw size={15} />
          {t('Сбросить')}
        </Button>
        <Button disabled={isSubmitting} type="submit">
          <Save size={15} />
          {submitLabel}
        </Button>
      </div>
    </div>
  )
}

function createPassword(): string {
  const values = crypto.getRandomValues(new Uint8Array(18))

  return Array.from(values, (value) => PASSWORD_ALPHABET[value % PASSWORD_ALPHABET.length]).join('')
}

function useConfigForm(onSaved?: () => void) {
  const snapshot = useSnapshot()
  const { t } = useTranslation()
  const { register, handleSubmit, formState, reset, setValue, control } = useForm<
    ConfigInput,
    unknown,
    ConfigOutput
  >({
    resolver: zodResolver(configFormSchema),
    defaultValues: { ...snapshot.config, revision: snapshot.app.configurationRevision },
  })
  const config = useWatch({ control })

  useDirty(formState.isDirty)

  useEffect(() => {
    if (!formState.isDirty) {
      reset({ ...snapshot.config, revision: snapshot.app.configurationRevision })
    }
  }, [snapshot.config, snapshot.app.configurationRevision, reset, formState.isDirty])

  const submit = handleSubmit(async ({ revision, ...values }) => {
    try {
      const saved = await unwrap(
        isWeb() ? saveConfig(values, revision) : api.configuration.save(values),
      )

      reset(saved)
      await useAppStore.getState().load()
      toast.success(t('Изменения сохранены'))
      onSaved?.()
    } catch {
      /* Central error dialog. */
    }
  })

  function generatePassword(): void {
    setValue('password', createPassword(), { shouldDirty: true })
  }

  function resetDefaults(): void {
    reset(
      { ...defaultServerConfig, revision: formState.defaultValues?.revision },
      { keepDefaultValues: true },
    )
  }

  return {
    snapshot,
    register,
    errors: formState.errors,
    isDirty: formState.isDirty,
    isSubmitting: formState.isSubmitting,
    config,
    submit,
    resetDefaults,
    generatePassword,
  }
}

export function ConfigForm({ onSaved }: { onSaved?: () => void }): React.JSX.Element {
  const form = useConfigForm(onSaved)
  const { t } = useTranslation()

  return (
    <form
      onSubmit={(event) => {
        void form.submit(event)
      }}
      className="config-form"
    >
      {form.snapshot.app.secretLocked ? (
        <Notice danger>
          {t(
            'Сохранённый пароль не удалось расшифровать. Введите новый пароль перед запуском сервера.',
          )}
        </Notice>
      ) : null}
      <ServerFields register={form.register} errors={form.errors} />
      <PasswordField
        register={form.register}
        error={form.errors.password?.message}
        onGenerate={form.generatePassword}
      />
      <PasswordStatus disabled={form.isDirty || form.isSubmitting} />
      <label className="check-field">
        <input type="checkbox" {...form.register('lanOnly')} />
        {t('Только локальная сеть')}
        <small>UDP 14001</small>
      </label>
      {form.snapshot.server.pid ? (
        <Notice>{t('Новые параметры применятся после перезапуска сервера.')}</Notice>
      ) : null}
      <ConfigFooter
        isDirty={form.isDirty}
        isSubmitting={form.isSubmitting}
        submitLabel={t(onSaved ? 'Продолжить' : 'Сохранить')}
        onReset={form.resetDefaults}
      />
    </form>
  )
}

export function ConfigurationPage(): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <>
      <PageTitle
        eyebrow="SERVER / CONFIGURATION"
        title={t('Настройки сервера')}
        description={t('Параметры запуска исследовательского комплекса.')}
      />
      <Panel title={t('Основные параметры')} label="ABIOTIC FACTOR">
        <ConfigForm />
      </Panel>
    </>
  )
}
