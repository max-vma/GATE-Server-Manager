import { useEffect, useState } from 'react'
import { RefreshCw, Save, Shield } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useResource } from '../hooks/use-resource'
import { useDirty } from '../hooks/use-dirty'
import { useAppStore, unwrap } from '../stores/app'
import { Button } from '../components/ui/button'
import { Empty, Notice, PageTitle, Panel } from '../components/common'
import { duration } from '../lib/utils'
export function PlayersPage(): React.JSX.Element {
  const { data, reload } = useResource(window.api.players.get); const snapshot = useAppStore((s) => s.snapshot)!; const { t } = useTranslation()
  return <><PageTitle eyebrow="OPERATIONS / PERSONNEL" title={t('Игроки')} description={t('Данные Steam Server Query. Обновляются при работающем процессе.')} actions={<Button variant="secondary" onClick={() => { void reload() }}><RefreshCw size={15} />{t('Обновить')}</Button>} /><Panel title={t('Игроки онлайн')} label={data?.count != null ? `${data.count} / ${data.max ?? '—'}` : 'NO QUERY DATA'}>{data?.players.length ? <table><thead><tr><th>{t('Имя')}</th><th>{t('Время подключения')}</th></tr></thead><tbody>{data.players.map((player, index) => <tr key={`${index}-${player.name}`}><td>{player.name}</td><td className="mono">{player.time !== undefined ? duration(player.time * 1000) : t('Нет данных')}</td></tr>)}</tbody></table> : <Empty title={t('Список игроков недоступен')}>{data?.available ? t('Query ответил, но не предоставил имена игроков. Количество отображается только при наличии в ответе.') : t('Сервер не отвечает на Query. Имена, Steam ID и ping не подменяются вымышленными данными.')}</Empty>}</Panel>{snapshot.installation.directory && <AdminEditor />}
    <Notice>{t('Управление банами недоступно: формат файла и удалённые команды не подтверждены официальной документацией.')}</Notice></>
}
function AdminEditor(): React.JSX.Element {
  const { data, reload } = useResource(window.api.players.getAdmins); const { t } = useTranslation()
  const [text, setText] = useState(''), [saving, setSaving] = useState(false)
  const snapshot = useAppStore((s) => s.snapshot)!
  useEffect(() => { if (data) setText(data.moderators.join('\n')) }, [data])
  const dirty = !!data && text !== data.moderators.join('\n'); useDirty(dirty)
  const ids = text.split(/\s+/).filter(Boolean)
  const valid = ids.every((id) => /^\d{17}$/.test(id))
  const active = ['starting', 'running', 'stopping', 'unknown'].includes(snapshot.server.status)
  async function save(): Promise<void> { if (!data) return; setSaving(true); try { await unwrap(window.api.players.saveAdmins({ revision: data.revision, moderators: ids })); await reload(); toast.success(t('Изменения сохранены')) } catch { /* Central error dialog. */ } finally { setSaving(false) } }
  return <Panel title={t('Администраторы')} label="ADMIN.INI / MODERATORS"><div className="admin-editor"><div><Shield size={25} className="accent" /><h3>SteamID64</h3><p className="muted">{t('Один 17-значный Steam ID на строку. Сохранение доступно только при остановленном сервере. Неизвестные секции Admin.ini сохраняются.')}</p></div><div><textarea aria-label="SteamID64" className="mono" rows={5} value={text} onChange={(e) => setText(e.target.value)} disabled={active} placeholder="7656119…" />{!valid && <p className="field-error">{t('Каждый Steam ID должен содержать 17 цифр.')}</p>}<Button disabled={!dirty || !valid || active || saving} onClick={() => { void save() }}><Save size={15} />{t('Сохранить')}</Button></div></div></Panel>
}
