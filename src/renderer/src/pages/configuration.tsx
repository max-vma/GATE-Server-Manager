import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import { Eye, EyeOff, KeyRound, Save, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { serverConfigSchema, defaultServerConfig, type ServerConfig } from '../../../shared/schemas'
import { useAppStore, unwrap } from '../stores/app'
import { useDirty } from '../hooks/use-dirty'
import { Button } from '../components/ui/button'
import { Notice, PageTitle, Panel } from '../components/common'

export function ConfigForm({ onSaved }: { onSaved?: () => void }): React.JSX.Element {
  const snapshot = useAppStore((s) => s.snapshot)!
  const { t } = useTranslation(); const [visible, setVisible] = useState(false)
  const form = useForm<z.input<typeof serverConfigSchema>, unknown, ServerConfig>({ resolver: zodResolver(serverConfigSchema), defaultValues: snapshot.config })
  const { register, handleSubmit, formState: { errors, isDirty, isSubmitting }, reset, watch, setValue } = form
  useDirty(isDirty)
  useEffect(() => { reset(snapshot.config) }, [snapshot.config, reset])
  const config = watch()
  const save = handleSubmit(async (values) => {
    try { const saved = await unwrap(window.api.configuration.save(values)); reset(saved); await useAppStore.getState().load(); toast.success(t('Изменения сохранены')); onSaved?.() } catch { /* Central error dialog. */ }
  })
  const fields = [
    ['name', 'Название сервера', 'text'], ['maxPlayers', 'Максимум игроков', 'number'],
    ['port', 'Игровой порт', 'number'], ['queryPort', 'Query-порт', 'number'], ['world', 'Активный мир', 'text'],
  ] as const
  return <form onSubmit={(e) => { void save(e) }} className="config-form">
    {snapshot.app.secretLocked && <Notice danger>{t('Сохранённый пароль не удалось расшифровать. Введите новый пароль перед запуском сервера.')}</Notice>}
    <div className="form-grid">{fields.map(([key, label, type]) => <label className={key === 'name' ? 'field span-2' : 'field'} key={key}><span>{t(label)}</span><input {...register(key, { valueAsNumber: type === 'number' })} type={type} aria-invalid={!!errors[key]} /><small className="field-error">{errors[key]?.message}</small>{key === 'maxPlayers' && <small>{t('Более 6 игроков не рекомендовано разработчиками.')}</small>}{key === 'world' && <small>{t('Имя папки мира. По умолчанию Cascade.')}</small>}</label>)}</div>
    <label className="field"><span>{t('Пароль сервера')}</span><div className="input-action"><input {...register('password')} type={visible ? 'text' : 'password'} autoComplete="new-password" /><Button type="button" variant="ghost" size="icon" aria-label={t(visible ? 'Скрыть пароль' : 'Показывать пароль')} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={17} /> : <Eye size={17} />}</Button><Button type="button" variant="ghost" size="icon" aria-label={t('Сгенерировать пароль')} onClick={() => { const values = crypto.getRandomValues(new Uint8Array(18)); setValue('password', Array.from(values, (value) => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'[value % 55]).join(''), { shouldDirty: true }) }}><KeyRound size={17} /></Button></div><small className="field-error">{errors.password?.message}</small><small>{t('Пароль защищён Windows safeStorage. Аргументы процесса могут быть доступны локальным администраторам.')}</small></label>
    <label className="check-field"><input type="checkbox" {...register('lanOnly')} />{t('Только локальная сеть')}<small>UDP 14001</small></label>
    <div className="code-preview"><span className="micro">{t('Предпросмотр запуска')}</span><code>-log -newconsole -useperfthreads -SteamServerName=&quot;{config.name}&quot; -MaxServerPlayers={config.maxPlayers} -PORT={config.port} -QueryPort={config.queryPort} -WorldSaveName=&quot;{config.world}&quot;{config.password ? ' -ServerPassword=••••••••' : ''}{config.lanOnly ? ' -LANOnly' : ''}</code></div>
    {snapshot.server.pid && <Notice>{t('Новые параметры применятся после перезапуска сервера.')}</Notice>}
    <div className="form-footer"><span className="muted">{isDirty ? t('Есть несохранённые изменения') : t('Параметры сохранены локально')}</span><div className="actions"><Button type="button" variant="secondary" onClick={() => reset(defaultServerConfig, { keepDefaultValues: true })}><RotateCcw size={15} />{t('Сбросить')}</Button><Button disabled={isSubmitting} type="submit"><Save size={15} />{t(onSaved ? 'Продолжить' : 'Сохранить')}</Button></div></div>
  </form>
}
export function ConfigurationPage(): React.JSX.Element {
  const { t } = useTranslation()
  return <><PageTitle eyebrow="SERVER / CONFIGURATION" title={t('Настройки сервера')} description={t('Параметры запуска исследовательского комплекса.')} /><Panel title={t('Основные параметры')} label="ABIOTIC FACTOR"><ConfigForm /></Panel></>
}
